import { notFound } from "next/navigation";
import { BookingScreen } from "@/components/book/booking-screen";
import { loadBarberStyles, loadBookingCatalog, loadBookingDay } from "@/server/public-booking";

export default async function BarberBookPage({ params }: { params: Promise<{ barberId: string }> }) {
  const { barberId } = await params;
  const { barbers } = await loadBookingCatalog();
  const barber = barbers.find((row) => row.id === barberId);
  if (!barber) notFound();
  const serviceId = barber.services[0]?.id;
  if (!serviceId) notFound();
  const [initial, styles] = await Promise.all([
    loadBookingDay({ barberId, serviceId }),
    loadBarberStyles(barberId),
  ]);
  return (
    <BookingScreen
      barberId={barber.id}
      barberName={barber.name}
      photoUrl={barber.photoUrl}
      services={barber.services}
      styles={styles}
      initial={{ ...initial, serviceId }}
    />
  );
}
