import { ProfilePage } from "@/components/profile-page";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ payment?: string | string[] }> }) {
  const { payment } = await searchParams;
  return <ProfilePage returning={typeof payment === "string" && /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(payment) ? payment : undefined} />;
}
