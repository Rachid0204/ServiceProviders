import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { CheckCircle2, Loader2, MessageCircle, ShieldCheck } from 'lucide-react';
import { interpolateCopy, uiText } from '../i18n/uiCopy.ts';
import { normalizeMoroccanPhone, type LanguageCode } from '../utils/marketplace.ts';

export interface PhoneOtpVerificationBoxProps {
  phone: string;
  lang: LanguageCode;
  firebaseUser?: User | null;
  verifiedPhoneE164: string | null;
  onPhoneVerified: (verifiedE164: string) => void;
}

const MOROCCO_E164_RE = /^\+212[5-7][0-9]{8}$/;

export const PhoneOtpVerificationBox: React.FC<PhoneOtpVerificationBoxProps> = ({
  phone,
  lang,
  firebaseUser,
  verifiedPhoneE164,
  onPhoneVerified,
}) => {
  const isAr = lang === 'ar';
  const copy = uiText(isAr).booking;
  const normalizedPhone = normalizeMoroccanPhone(phone);
  const isPhoneValid = MOROCCO_E164_RE.test(normalizedPhone);
  const isAlreadyVerified = Boolean(
    verifiedPhoneE164 && isPhoneValid && verifiedPhoneE164 === normalizedPhone
  );

  const [codeSent, setCodeSent] = useState<boolean>(false);
  const [otpCode, setOtpCode] = useState<string>('');
  const [cooldownSec, setCooldownSec] = useState<number>(0);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  if (isAlreadyVerified) {
    return (
      <div
        data-testid="phone-otp-verified-badge"
        className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs text-emerald-900"
      >
        <div className="flex items-center gap-2 font-semibold">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{copy.otpPhoneVerifiedBadge}</span>
        </div>
        <span dir="ltr" className="font-mono-tabular font-bold text-emerald-800">
          {verifiedPhoneE164}
        </span>
      </div>
    );
  }

  const handleSendOtp = async () => {
    if (!firebaseUser || !isPhoneValid || isSending || cooldownSec > 0) return;
    setErrorMsg(null);
    setIsSending(true);
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch('/api/auth/phone-otp/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ phone: normalizedPhone, lang }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        sent?: boolean;
        cooldownSec?: number;
        code?: string;
        error?: string;
      };
      if (!res.ok) {
        if (payload.code === 'OTP_GATEWAY_UNAVAILABLE' || res.status === 503) {
          setErrorMsg(copy.otpGatewayUnavailable);
        } else {
          setErrorMsg(payload.error || copy.otpGenericError);
        }
        return;
      }
      setCodeSent(true);
      setCooldownSec(Number(payload.cooldownSec || 60));
    } catch {
      setErrorMsg(copy.otpGenericError);
    } finally {
      setIsSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!firebaseUser || !isPhoneValid || isVerifying) return;
    const cleanCode = otpCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setErrorMsg(copy.otpGenericError);
      return;
    }
    setErrorMsg(null);
    setIsVerifying(true);
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch('/api/auth/phone-otp/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ phone: normalizedPhone, code: cleanCode }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        verified?: boolean;
        phoneE164?: string;
        error?: string;
      };
      if (!res.ok || !payload.verified) {
        setErrorMsg(payload.error || copy.otpGenericError);
        return;
      }
      await firebaseUser.getIdToken(true);
      onPhoneVerified(payload.phoneE164 || normalizedPhone);
    } catch {
      setErrorMsg(copy.otpGenericError);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div
      data-testid="phone-otp-verification-box"
      className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-3 text-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold text-slate-900">{copy.otpVerifyTitle}</div>
            <p className="text-slate-600 leading-relaxed">{copy.otpVerifySubtitle}</p>
          </div>
        </div>

        <button
          type="button"
          data-testid="phone-otp-send-btn"
          disabled={!firebaseUser || !isPhoneValid || isSending || cooldownSec > 0}
          onClick={() => void handleSendOtp()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold shrink-0 cursor-pointer"
        >
          {isSending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>
            {isSending
              ? copy.otpSendingBtn
              : cooldownSec > 0
              ? interpolateCopy(copy.otpResendCountdown, { v0: cooldownSec })
              : copy.otpSendBtn}
          </span>
        </button>
      </div>

      {!isPhoneValid && (
        <p className="text-[11px] font-medium text-amber-900">{copy.otpChangePhoneHint}</p>
      )}

      {codeSent && (
        <div className="flex flex-wrap items-end gap-2 pt-1">
          <div className="flex-1 min-w-[140px]">
            <label
              htmlFor="phone-otp-code-input"
              className="block text-[11px] font-semibold text-slate-700 mb-1"
            >
              {copy.otpCodeLabel}
            </label>
            <input
              id="phone-otp-code-input"
              data-testid="phone-otp-code-input"
              type="text"
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={copy.otpCodePlaceholder}
              className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <button
            type="button"
            data-testid="phone-otp-confirm-btn"
            disabled={isVerifying || otpCode.length < 6}
            onClick={() => void handleVerifyOtp()}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold cursor-pointer"
          >
            {isVerifying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>{isVerifying ? copy.otpConfirmingBtn : copy.otpConfirmBtn}</span>
          </button>
        </div>
      )}

      {errorMsg && (
        <p data-testid="phone-otp-error" className="text-[11px] font-semibold text-rose-700">
          {errorMsg}
        </p>
      )}
    </div>
  );
};
