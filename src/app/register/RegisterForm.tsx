"use client";

import { useState, useEffect, Suspense } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { resolveMetrikaClientId, getMetrikaClientIdFromSearchParams } from "@/lib/metrika-client-id";
import {
  parseRegistrationUtmFromSearchParams,
  buildDashboardStartUrl,
  rememberRegistrationUtm,
  resolveRegistrationSubtitle,
} from "@/lib/registration-utm";
import { rememberLoginNext } from "@/lib/login-next";
import VkIdLogin from "@/components/auth/VkIdLogin";
import { rememberGeneratorStyle } from "@/components/dashboard/GeneratorStyleImporter";
import YandexIdLogin from "@/components/auth/YandexIdLogin";
import { REFERRAL_BONUS_DAYS } from "@/lib/referral-shared";
import { trackMetrikaGoal } from "@/lib/track-event";
import RegisterQuickQr from "@/components/auth/RegisterQuickQr";
import { registerQuickMode } from "@/lib/register-draft";

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const refCode = searchParams.get("ref");
  const establishmentInvite = searchParams.get("establishmentInvite");
  const [invitePreview, setInvitePreview] = useState<{
    establishmentName: string;
    email: string;
    inviterName: string;
  } | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [consentPd, setConsentPd] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Сначала QR по ссылке, потом регистрация (см. RegisterQuickQr).
  const quickMode = registerQuickMode(searchParams);
  const [quickReady, setQuickReady] = useState(false);
  const [quickSkipped, setQuickSkipped] = useState(false);
  const showQuick = quickMode !== null && !quickSkipped;
  const showForm = !showQuick || quickReady;
  const registerSubtitle = resolveRegistrationSubtitle(searchParams);

  useEffect(() => {
    if (!establishmentInvite) return;
    fetch(`/api/establishments/invite-preview?token=${encodeURIComponent(establishmentInvite)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.email) {
          setInvitePreview(data);
          setEmail(data.email);
        }
      })
      .catch(() => {});
  }, [establishmentInvite]);

  useEffect(() => {
    // Настоящий просмотр формы регистрации. URL-цель «App: визит /register» засчитывается
    // и на клик по ссылке на лендинге (trackLinks), поэтому для визита нужна JS-цель.
    trackMetrikaGoal("register_view");
  }, []);

  useEffect(() => {
    // Кнопки VK / Яндекс сами запоминают метки, но на шаге «сначала QR» их ещё нет на экране,
    // а «Войти» уводит на /login без параметров.
    rememberRegistrationUtm(window.location.search);
    rememberLoginNext(window.location.pathname, window.location.search);
  }, [searchParams]);

  useEffect(() => {
    // Дизайн из генератора на лендинге переживает и вход через VK / Яндекс (уход со страницы).
    rememberGeneratorStyle(searchParams);
  }, [searchParams]);

  useEffect(() => {
    const fromQuery = getMetrikaClientIdFromSearchParams(searchParams);
    if (fromQuery) sessionStorage.setItem("qrstars_ym_uid", fromQuery);
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    if (!email.trim()) {
      setError("Укажите email");
      setLoading(false);
      return;
    }
    if (!password) {
      setError("Укажите пароль");
      setLoading(false);
      return;
    }
    if (!confirmPassword) {
      setError("Подтвердите пароль");
      setLoading(false);
      return;
    }

    if (password !== confirmPassword) {
      setError("Пароли не совпадают");
      setLoading(false);
      return;
    }

    if (password.length < 6) {
      setError("Пароль должен быть не менее 6 символов");
      setLoading(false);
      return;
    }

    if (!consentPd) {
      setError("Необходимо дать согласие на обработку и передачу персональных данных");
      setLoading(false);
      return;
    }

    const registrationUtm = parseRegistrationUtmFromSearchParams(searchParams);
    const metrikaClientId = resolveMetrikaClientId(searchParams) || (typeof sessionStorage !== "undefined" ? sessionStorage.getItem("qrstars_ym_uid") : null);

    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        name,
        phone,
        consentPd: true,
        ref: refCode || undefined,
        establishmentInvite: establishmentInvite || undefined,
        ...(registrationUtm ? { registrationUtm } : {}),
        ...(metrikaClientId ? { metrikaClientId } : {}),
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      setError(data.error || "Ошибка регистрации");
      setLoading(false);
      return;
    }

    const result = await signIn("credentials", {
      email: data.user?.email ?? email.trim().toLowerCase(),
      password,
      redirect: false,
    });

    if (result?.error) {
      setError("Аккаунт создан, но не удалось войти автоматически");
      setLoading(false);
      return;
    }

    router.push(buildDashboardStartUrl(searchParams));
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50 to-white flex items-center justify-center px-4 py-8">
      <div className="max-w-sm w-full space-y-5">
        <div className="text-center">
          <a
            href="https://qrstars.ru"
            className="inline-flex"
            aria-label="Перейти на сайт QrStars"
          >
            <img src="/logo.svg" alt="QrStars" className="h-10 w-auto" />
          </a>
          {!showQuick && <p className="text-gray-500 mt-2">{registerSubtitle}</p>}
          <p className="mt-1 text-sm font-medium text-indigo-700">
            Бесплатно навсегда · банковская карта не нужна
          </p>
        </div>

        {invitePreview && (
          <div className="bg-indigo-50 text-indigo-900 px-4 py-3 rounded-lg text-sm">
            <strong>{invitePreview.inviterName}</strong> приглашает вас в заведение{" "}
            <strong>{invitePreview.establishmentName}</strong>. Зарегистрируйтесь с email{" "}
            <strong>{invitePreview.email}</strong>.
          </div>
        )}

        {refCode && !invitePreview && (
          <div className="bg-emerald-50 text-emerald-900 px-4 py-3 rounded-lg text-sm">
            🎁 Вас пригласил друг: если подключите PRO, получите{" "}
            <strong>{REFERRAL_BONUS_DAYS} дней PRO в подарок</strong> сверх оплаченного.
          </div>
        )}

        {showQuick && quickMode && (
          <RegisterQuickQr
            mode={quickMode}
            query={searchParams.toString()}
            onReadyChange={setQuickReady}
            onSkip={() => setQuickSkipped(true)}
          />
        )}

        {showForm && (
        <>
        {error && (
          <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>
        )}

        <div className="mx-auto w-full max-w-[400px] space-y-3">
          <YandexIdLogin />
          <VkIdLogin />
        </div>

        <div className="flex items-center gap-3 text-xs text-gray-400">
          <span className="h-px flex-1 bg-gray-200" />
          <span>или по email</span>
          <span className="h-px flex-1 bg-gray-200" />
        </div>

        {/* Кнопки VK и Яндекса — вне <form>: VK SDK рисует <button> без type, и Enter
            в поле пароля «нажимал» его вместо отправки формы (уводил в VK). */}
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <Input
          id="name"
          label="Имя"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Иван Иванов"
        />

        <Input
          id="email"
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          readOnly={!!invitePreview}
          placeholder="owner@example.com"
        />

        <Input
          id="phone"
          label="Телефон (необязательно)"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+7 (999) 123-45-67"
        />
        <p className="-mt-3 text-xs text-gray-500">Нужен, чтобы восстановить доступ, если забудете пароль.</p>

        <Input
          id="password"
          label="Пароль"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Минимум 6 символов"
        />

        <Input
          id="confirmPassword"
          label="Подтвердите пароль"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Повторите пароль"
        />

        <label className="flex items-start gap-3 cursor-pointer text-sm text-gray-600">
          <input
            type="checkbox"
            checked={consentPd}
            onChange={(e) => setConsentPd(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>
            Принимаю условия{" "}
            <Link
              href="/offer"
              target="_blank"
              className="text-indigo-600 hover:text-indigo-800 font-medium"
            >
              публичной оферты
            </Link>
            {" "}и{" "}
            <a
              href="https://qrstars.ru/politika-konfidencialnosti.html"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-600 hover:text-indigo-800 font-medium"
            >
              политики конфиденциальности
            </a>
            .
          </span>
        </label>

        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? "Создаём аккаунт..." : "Зарегистрироваться"}
        </Button>
        </form>
        </>
        )}

        <p className="text-sm text-gray-500 text-center">
          Уже есть аккаунт?{" "}
          <Link href="/login" className="text-indigo-600 hover:text-indigo-800 font-medium">
            Войти
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
