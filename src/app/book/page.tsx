import { HomeScreen } from "@/components/book/home-screen";
import { DateTime } from "luxon";
import { loadBookingCatalog } from "@/server/public-booking";

export default async function BookHomePage() {
  const { shop, barbers } = await loadBookingCatalog();
  const zone = shop?.timezone ?? "Africa/Addis_Ababa";
  const greetingDate = DateTime.now().setZone(zone).toFormat("cccc, LLLL d");
  return <HomeScreen greetingDate={greetingDate} barbers={barbers} shopName={shop?.name ?? "Elias Beauty Salon"} />;
}
