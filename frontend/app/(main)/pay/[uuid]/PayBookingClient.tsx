"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle } from "lucide-react";
import { PaymentStep } from "@/components/PaymentStep";

interface PayBooking {
    id: number;
    uuid: string;
    date: string;
    time: string;
    duration: number;
    adults: number;
    kids: number;
    spectators: number;
    amount: number;
    discount: number;
    voucherCode: string | null;
    name: string;
    email: string;
    phone: string;
}

export default function PayBookingClient({ booking }: { booking: PayBooking }) {
    const router = useRouter();
    const [done, setDone] = useState(false);

    const guests = [
        booking.adults ? `${booking.adults} Ninja Warrior${booking.adults > 1 ? "s" : ""}` : null,
        booking.kids ? `${booking.kids} Little Ninja${booking.kids > 1 ? "s" : ""}` : null,
        booking.spectators ? `${booking.spectators} Spectator${booking.spectators > 1 ? "s" : ""}` : null,
    ].filter(Boolean).join(", ");

    if (done) {
        return (
            <div className="bg-surface-800/50 rounded-3xl border border-white/10 p-8 text-center">
                <CheckCircle className="w-14 h-14 text-success mx-auto mb-4" />
                <h2 className="text-3xl font-display font-black text-white mb-2">Booking confirmed!</h2>
                <p className="text-white/70 mb-6">Your ticket has been sent to {booking.email}.</p>
                <Link href={`/tickets/${booking.uuid}`} className="inline-block px-8 py-3 rounded-full bg-primary text-black font-bold">
                    View Ticket
                </Link>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="bg-surface-800/50 rounded-3xl border border-white/10 p-6 space-y-3 text-white/80">
                <div className="flex justify-between"><span>Date &amp; Time</span>
                    <span className="font-bold text-white">
                        {new Date(booking.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} at {booking.time?.slice(0, 5)}
                    </span>
                </div>
                <div className="flex justify-between"><span>Duration</span><span className="font-bold text-white">{booking.duration} Minutes</span></div>
                <div className="flex justify-between"><span>Guests</span><span className="font-bold text-white text-right">{guests}</span></div>
                {booking.discount > 0 && (
                    <div className="flex justify-between text-green-400">
                        <span>Voucher {booking.voucherCode}</span>
                        <span>- ₹ {Math.round(booking.discount).toLocaleString("en-IN")}</span>
                    </div>
                )}
            </div>

            <div className="bg-surface-800/50 rounded-3xl border border-white/10 p-6">
                <PaymentStep
                    bookingId={booking.id}
                    bookingType="session"
                    amount={Math.round(booking.amount)}
                    bookingDetails={{
                        date: booking.date,
                        time: booking.time,
                        name: booking.name,
                        email: booking.email,
                        phone: booking.phone,
                    }}
                    onSuccess={() => setDone(true)}
                    onBack={() => router.push("/book")}
                />
            </div>
        </div>
    );
}
