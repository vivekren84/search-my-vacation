import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import { SplitCardAuth } from "@/components/auth/CustomerAuthModal";

export const metadata = {
  title: "Sign In",
  description: "Sign in or create your Search My Vacation traveller account.",
};

export default function LoginPage() {
  return (
    <>
      <Header />
      <main className="flex min-h-[calc(100vh-14rem)] items-center justify-center bg-[#FFFDFC] px-4 py-12 dark:bg-[#0E0D0C]">
        <SplitCardAuth mode="page" initialTab="signin" />
      </main>
      <PublicFooter />
    </>
  );
}
