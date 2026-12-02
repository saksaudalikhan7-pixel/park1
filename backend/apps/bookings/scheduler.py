"""
Tiny in-process scheduler for booking housekeeping (see maintenance.py).

The site runs one gunicorn worker on Azure App Service with no separate job
runner, so a daemon thread in the web process runs the maintenance every
15 minutes. It only starts under gunicorn (never during migrate, tests or
management commands) and can be turned off with BOOKING_BACKGROUND_JOBS=false.
All work is idempotent, so a duplicate run (e.g. two workers) is harmless.
"""
import logging
import os
import sys
import threading

logger = logging.getLogger(__name__)

INTERVAL_SECONDS = 15 * 60
FIRST_RUN_DELAY_SECONDS = 3 * 60  # let the app finish starting first

_started = False
_lock = threading.Lock()


def _should_start():
    if os.getenv('BOOKING_BACKGROUND_JOBS', 'true').lower() in ('0', 'false', 'no', 'off'):
        return False
    program = os.path.basename(sys.argv[0] if sys.argv else '')
    return 'gunicorn' in program


def _loop(stop_event):
    from .maintenance import run_maintenance
    if stop_event.wait(FIRST_RUN_DELAY_SECONDS):
        return
    while not stop_event.is_set():
        try:
            result = run_maintenance()
            logger.info(f"Booking maintenance run: {result}")
        except Exception as exc:  # the thread must never die
            logger.error(f"Booking maintenance crashed: {exc}", exc_info=True)
        if stop_event.wait(INTERVAL_SECONDS):
            return


def start():
    global _started
    with _lock:
        if _started or not _should_start():
            return
        _started = True
    stop_event = threading.Event()
    thread = threading.Thread(target=_loop, args=(stop_event,), name='booking-maintenance', daemon=True)
    thread.start()
    logger.info("Booking maintenance scheduler started (every 15 minutes)")
