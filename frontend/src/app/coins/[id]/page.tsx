import { CoinPage } from "@/components/coin-page";

export default async function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CoinPage key={id} id={id} />;
}
