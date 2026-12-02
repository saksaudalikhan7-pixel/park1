"""
Automatic housekeeping for online session bookings.

1. send_payment_reminders(): one "complete your payment" email for customers
   who started a booking but did not pay (only recent bookings for a future
   visit, never twice, never when the same customer already paid).
2. expire_unpaid_bookings(): unpaid bookings whose time slot has passed are
   marked EXPIRED so admin lists and counts only show real bookings. Before
   expiring, any Razorpay order on the booking is re-checked; if Razorpay has
   captured money the booking is left untouched for staff to review.

Run every 15 minutes by apps.bookings.scheduler (inside the web process) and
on demand with `python manage.py run_booking_maintenance`.
"""
import logging
from datetime import datetime, timedelta

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

logger = logging.getLogger(__name__)

PAID = ['PAID', 'PARTIAL']
CLOSED = ['CANCELLED', 'EXPIRED']

REMINDER_AFTER = timedelta(minutes=45)      # give customers time to finish paying first
REMINDER_MAX_AGE = timedelta(days=3)        # only recent abandoned bookings
REMINDER_MIN_LEAD = timedelta(hours=2)      # visit must still be ahead
EXPIRE_AFTER_SLOT = timedelta(hours=2)      # slot started more than 2h ago


def _slot(booking):
    if not booking.date or not booking.time:
        return None
    return timezone.make_aware(datetime.combine(booking.date, booking.time))


def site_url():
    return getattr(settings, 'FRONTEND_URL', 'https://www.ninjainflatablepark.com').rstrip('/')


def _unpaid_online_sessions():
    from .models import Booking
    return (Booking.objects
            .filter(payment_status='PENDING', type='SESSION', paid_amount__lte=0)
            .exclude(booking_status__in=CLOSED))


def _customer_paid_same_day(booking):
    from .models import Booking
    return Booking.objects.filter(
        Q(email__iexact=booking.email) | Q(phone=booking.phone),
        date=booking.date, payment_status__in=PAID,
    ).exclude(pk=booking.pk).exclude(booking_status__in=CLOSED).exists()


def send_payment_reminders(now=None, limit=20, dry_run=False):
    """Send at most `limit` reminder emails. Returns a list of booking ids handled."""
    from .models import Booking
    from apps.emails.services import email_service

    now = now or timezone.now()
    candidates = (_unpaid_online_sessions()
                  .filter(payment_reminder_sent_at__isnull=True,
                          created_at__lte=now - REMINDER_AFTER,
                          created_at__gte=now - REMINDER_MAX_AGE,
                          date__gte=timezone.localdate(now))
                  .exclude(email__isnull=True).exclude(email='')
                  .order_by('created_at'))

    sent = []
    for booking in candidates[:200]:
        if len(sent) >= limit:
            break
        slot = _slot(booking)
        if slot is None or slot < now + REMINDER_MIN_LEAD:
            continue
        if _customer_paid_same_day(booking):
            continue
        # Still on the payment screen? (order created in the last 45 minutes)
        if booking.payments.filter(created_at__gte=now - REMINDER_AFTER).exists():
            continue
        # One reminder per email address per day, even with several unpaid bookings
        if Booking.objects.filter(email__iexact=booking.email,
                                  payment_reminder_sent_at__gte=now - timedelta(hours=24)).exists():
            continue
        if dry_run:
            sent.append(booking.id)
            continue
        # Claim atomically so a booking can never get two reminders
        claimed = Booking.objects.filter(pk=booking.pk, payment_reminder_sent_at__isnull=True) \
            .update(payment_reminder_sent_at=now)
        if not claimed:
            continue
        try:
            email_service.send_email(
                email_type='BOOKING_REMINDER',
                recipient_email=booking.email,
                recipient_name=booking.name,
                subject='Complete your booking - Ninja Inflatable Park',
                template_name='emails/booking/payment_reminder.html',
                context={
                    'customer_name': booking.name,
                    'booking_date': booking.date,
                    'booking_time': booking.time,
                    'duration': booking.duration,
                    'adults': booking.adults,
                    'kids': booking.kids,
                    'spectators': booking.spectators,
                    'amount': booking.amount,
                    'pay_url': f"{site_url()}/pay/{booking.uuid}",
                    'book_url': f"{site_url()}/book",
                },
                booking=booking,
            )
            sent.append(booking.id)
        except Exception as exc:  # never break the loop / the web process
            logger.error(f"Payment reminder for booking {booking.id} failed: {exc}")
    if sent:
        logger.info(f"Payment reminders {'(dry run) ' if dry_run else ''}for bookings: {sent}")
    return sent


def _razorpay_captured(booking):
    """
    True/False whether Razorpay captured money for any of this booking's orders.
    None when it could not be checked (then we do not expire).
    """
    orders = list(booking.payments.filter(provider='RAZORPAY').exclude(status='SUCCESS')
                  .values_list('order_id', flat=True))
    if not orders:
        return False
    try:
        from apps.payments.services import payment_service
        if payment_service.gateway.get_provider_name() != 'RAZORPAY':
            return None
        client = payment_service.gateway.client
        for order_id in orders:
            items = client.order.payments(order_id).get('items', [])
            if any(i.get('status') in ('captured', 'authorized') for i in items):
                return True
        return False
    except Exception as exc:
        logger.warning(f"Could not check Razorpay for booking {booking.id}: {exc}")
        return None


def expire_unpaid_bookings(now=None, limit=25, dry_run=False):
    """Mark unpaid bookings whose slot has passed as EXPIRED. Returns (expired_ids, needs_review_ids)."""
    from .models import Booking

    now = now or timezone.now()
    cutoff = now - EXPIRE_AFTER_SLOT
    candidates = (_unpaid_online_sessions()
                  .filter(date__lte=timezone.localdate(cutoff))
                  .exclude(payments__status='SUCCESS')
                  .distinct().order_by('date', 'time'))

    expired, review = [], []
    for booking in candidates[:limit * 4]:
        if len(expired) >= limit:
            break
        slot = _slot(booking)
        if slot is None or slot > cutoff:
            continue
        captured = _razorpay_captured(booking)
        if captured is None:
            continue
        if captured:
            review.append(booking.id)  # money was taken: leave it for staff / payment repair
            continue
        if not dry_run:
            Booking.objects.filter(pk=booking.pk, payment_status='PENDING') \
                .exclude(booking_status__in=CLOSED).update(booking_status='EXPIRED', updated_at=now)
        expired.append(booking.id)
    if expired or review:
        logger.info(f"Expired unpaid bookings {'(dry run) ' if dry_run else ''}{expired}; "
                    f"paid on Razorpay but not recorded (left as is): {review}")
    return expired, review


def run_maintenance(dry_run=False):
    from django.db import close_old_connections
    close_old_connections()
    result = {}
    try:
        result['reminders'] = send_payment_reminders(dry_run=dry_run)
    except Exception as exc:
        logger.error(f"send_payment_reminders failed: {exc}", exc_info=True)
        result['reminders_error'] = str(exc)
    try:
        expired, review = expire_unpaid_bookings(dry_run=dry_run)
        result['expired'] = expired
        result['paid_on_razorpay_not_recorded'] = review
    except Exception as exc:
        logger.error(f"expire_unpaid_bookings failed: {exc}", exc_info=True)
        result['expire_error'] = str(exc)
    close_old_connections()
    return result
