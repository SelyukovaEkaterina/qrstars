import type { Metadata } from "next";
import UxcheckWidget from "@/components/UxcheckWidget";

export const metadata: Metadata = {
  title: "Регистрация — QrStars",
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <UxcheckWidget />
    </>
  );
}
