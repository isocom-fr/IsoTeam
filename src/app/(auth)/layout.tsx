import Link from "next/link";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-4 py-10">
      <Link href="/" className="mb-8"><Logo /></Link>
      <div className="card w-full max-w-sm p-6 shadow-sm sm:p-8">{children}</div>
    </div>
  );
}
