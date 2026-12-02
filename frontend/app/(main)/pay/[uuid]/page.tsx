import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle, Clock } from "lucide-react";
import PayBookingClient from "./PayBookingClient";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const dynamic = "force-dynamic";
export const metadata = {
    title: "Complete your booking | Ninja Inflatable Park",
    robots: { index: false, follow: false },
};

async function getBooking(uuid: string) {
    if (!UUID_RE.test(uuid)) return null;
    try {
        const res = await fetch(`${API_URL}/bookings/bookings/ticket/${uuid}/`, { cache: "no-store" });
        if (!res.ok) return null;
        return await res.json();
    } catch {
        return null;
    }
}

function slotHasPassed(date: string, time: string) {
    // Booking times are park local time (India, UTC+5:30)
    const slot = new Date(`${date}T${(time || "00:00").slice(0, 5)}:00+05:30`);
    return Number.isNaN(slot.getTime()) ? false : slot.getTime() < Date.now();
}

function Shell({ children }: { children: React.ReactNode }) {
    return (
        <main className="bg-background min-h-screen pt-28 pb-16 px-4">
            <div className="max-w-2xl mx-auto">{children}</div>
        </main>
    );
}

export default async function PayBookingPage({ params }: { params: { uuid: string } }) {
    const booking = await getBooking(params.uuid);
    if (!booking) notFound();

    const paid = ["PAID", "PARTIAL"].includes(booking.payment_status);
    const closed = ["CANCELLED", "EXPIRED"].includes(booking.booking_status) ||
        slotHasPassed(booking.date, booking.time);

    if (paid) {
        return (
            <Shell>
                <div className="bg-surface-800/50 rounded-3xl border border-white/10 p-8 text-center">
                    <CheckCircle className="w-14 h-14 text-success mx-auto mb-4" />
                    <h1 className="text-3xl font-display font-black text-white mb-2">This booking is already paid</h1>
                    <p className="text-white/70 mb-6">Your ticket was sent to your email. You can also open it here.</p>
                    <Link href={`/tickets/${booking.uuid}`} className="inline-block px-8 py-3 rounded-full bg-primary text-black font-bold">
                        View Ticket
                    </Link>
                </div>
            </Shell>
        );
    }

    if (closed) {
        return (
            <Shell>
                <div className="bg-surface-800/50 rounded-3xl border border-white/10 p-8 text-center">
                    <Clock className="w-14 h-14 text-secondary mx-auto mb-4" />
                    <h1 className="text-3xl font-display font-black text-white mb-2">This booking has expired</h1>
                    <p className="text-white/70 mb-6">
                        The payment was not completed before the session time, so this slot was not reserved.
                        Please make a new booking for another date or time.
                    </p>
                    <Link href="/book" className="inline-block px-8 py-3 rounded-full bg-primary text-black font-bold">
                        Book Again
                    </Link>
                </div>
            </Shell>
        );
    }

    return (
        <Shell>
            <div className="text-center mb-8">
                <h1 className="text-4xl md:text-5xl font-display font-black mb-3">
                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary via-secondary to-accent">
                        Complete your booking
                    </span>
                </h1>
                <p className="text-white/70">Your slot is reserved as soon as the payment is completed.</p>
            </div>
            <PayBookingClient
                booking={{
                    id: booking.id,
                    uuid: booking.uuid,
                    date: booking.date,
                    time: booking.time,
                    duration: booking.duration,
                    adults: booking.adults,
                    kids: booking.kids,
                    spectators: booking.spectators,
                    amount: Number(booking.amount),
                    discount: Number(booking.discount_amount || 0),
                    voucherCode: booking.voucher_code || null,
                    name: booking.name,
                    email: booking.email,
                    phone: booking.phone || "",
                }}
            />
        </Shell>
    );
}
