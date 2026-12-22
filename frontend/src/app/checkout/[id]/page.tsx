import { notFound } from "next/navigation";
import { DemoCheckout } from "@/components/demo-checkout";

export default async function CheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/i.test(id)) notFound();
  return <DemoCheckout id={id} />;
}
