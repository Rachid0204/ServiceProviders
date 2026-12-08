import { normalizeMoroccanPhone } from './phoneAndFormatting.ts';
import {
  DISPUTE_REASONS,
  MAX_BIO_LEN,
  MAX_DESC_LEN,
  MAX_NAME_LEN,
  MAX_NEIGHBORHOOD_LEN,
  MIN_DESC_LEN,
  MIN_NAME_LEN,
  MIN_NEIGHBORHOOD_LEN,
  MOROCCAN_CITIES,
  PHONE_REGEX,
  SERVICE_CATEGORIES,
  SERVICE_PRICING_MODELS,
  TIME_SLOTS,
  UID_REGEX,
  type DisputeReason,
  type DisputeStatus,
  type JobPostValidationResult,
  type LanguageCode,
  type MoroccanCity,
  type ProfileValidationResult,
  type RequestValidationResult,
  type ServiceCategory,
  type ServicePricingModel,
  type TimeSlot,
} from './types.ts';

export function validateUserProfileInput(input: {
  role: string;
  fullName: string;
  phone: string;
  city: string;
  neighborhood: string;
  languagePref: LanguageCode;
  specialty?: string;
  hourlyRateMad?: number;
  bio?: string;
}): ProfileValidationResult {
  const errors: ProfileValidationResult['errors'] = {};
  const trimmedName = input.fullName.trim();
  const trimmedNeighborhood = input.neighborhood.trim();
  const normalizedPhone = normalizeMoroccanPhone(input.phone.trim());

  if (input.role !== 'client' && input.role !== 'provider' && input.role !== 'both') {
    errors.role =
      input.languagePref === 'ar'
        ? 'يرجى اختيار نوع الحساب'
        : 'Veuillez sélectionner un rôle valide.';
  }

  if (trimmedName.length < MIN_NAME_LEN || trimmedName.length > MAX_NAME_LEN) {
    errors.fullName =
      input.languagePref === 'ar'
        ? 'الاسم الكامل يجب أن يتكون من حرفين إلى 80 حرفاً'
        : 'Le nom complet doit contenir entre 2 et 80 caractères.';
  }

  if (!PHONE_REGEX.test(normalizedPhone)) {
    errors.phone =
      input.languagePref === 'ar'
        ? 'رقم الهاتف المغربي غير صالح (مثال: +212661234567)'
        : 'Numéro marocain invalide (format requis : +2126XXXXXXXX ou 06XXXXXXXX).';
  }

  if (!MOROCCAN_CITIES.includes(input.city as MoroccanCity)) {
    errors.city =
      input.languagePref === 'ar'
        ? 'يرجى اختيار مدينة مغربية مدعومة'
        : 'Veuillez choisir une ville marocaine prise en charge.';
  }

  if (
    trimmedNeighborhood.length < MIN_NEIGHBORHOOD_LEN ||
    trimmedNeighborhood.length > MAX_NEIGHBORHOOD_LEN
  ) {
    errors.neighborhood =
      input.languagePref === 'ar'
        ? 'يرجى إدخال اسم الحي (حرفين على الأقل)'
        : 'Veuillez préciser votre quartier (2 à 80 caractères).';
  }

  if (input.bio && input.bio.trim().length > MAX_BIO_LEN) {
    errors.bio =
      input.languagePref === 'ar'
        ? 'النبذة التعريفية لا يجب أن تتجاوز 500 حرف'
        : 'La biographie ne doit pas dépasser 500 caractères.';
  }

  if (
    (input.role === 'provider' || input.role === 'both') &&
    input.hourlyRateMad !== undefined &&
    (Number.isNaN(input.hourlyRateMad) ||
      input.hourlyRateMad < 50 ||
      input.hourlyRateMad > 50000)
  ) {
    errors.hourlyRateMad =
      input.languagePref === 'ar'
        ? 'التعريفة بالساعة يجب أن تكون بين 50 و 50000 د.م.'
        : 'Le tarif horaire doit être compris entre 50 et 50 000 DH.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedPhone,
  };
}

export function validateServiceRequestInput(
  input: {
    clientName: string;
    clientPhone: string;
    serviceType?: string;
    neighborhood: string;
    addressPin?: string;
    description: string;
    preferredDate: string;
    preferredTimeSlot?: string;
    paymentMethod?: string;
  },
  lang: LanguageCode
): RequestValidationResult {
  const errors: RequestValidationResult['errors'] = {};
  const normalizedPhone = normalizeMoroccanPhone(input.clientPhone.trim());

  if (
    input.clientName.trim().length < MIN_NAME_LEN ||
    input.clientName.trim().length > MAX_NAME_LEN
  ) {
    errors.clientName =
      lang === 'ar'
        ? 'يرجى إدخال الاسم الكامل (حرفين على الأقل)'
        : 'Veuillez saisir votre nom complet (2 à 80 caractères).';
  }

  if (!PHONE_REGEX.test(normalizedPhone)) {
    errors.clientPhone =
      lang === 'ar'
        ? 'رقم الهاتف المغربي غير صالح (مثال: +212661234567)'
        : 'Numéro marocain invalide (ex: +212661234567 ou 0661234567).';
  }

  if (input.serviceType !== undefined && input.serviceType.trim().length < 2) {
    errors.serviceType =
      lang === 'ar'
        ? 'يرجى اختيار نوع الخدمة المطلوبة'
        : 'Veuillez sélectionner le type de prestation.';
  }

  if (
    input.neighborhood.trim().length < MIN_NEIGHBORHOOD_LEN ||
    input.neighborhood.trim().length > MAX_NEIGHBORHOOD_LEN
  ) {
    errors.neighborhood =
      lang === 'ar' ? 'يرجى تحديد الحي السكني' : 'Veuillez indiquer votre quartier.';
  }

  if (
    input.addressPin !== undefined &&
    (input.addressPin.trim().length < 3 || input.addressPin.trim().length > 160)
  ) {
    errors.addressPin =
      lang === 'ar'
        ? 'يرجى إدخال العنوان أو نقطة الالتقاء (3 أحرف على الأقل)'
        : 'Veuillez préciser l’adresse ou le repère de localisation (min. 3 caractères).';
  }

  if (
    input.description.trim().length < MIN_DESC_LEN ||
    input.description.trim().length > MAX_DESC_LEN
  ) {
    errors.description =
      lang === 'ar'
        ? 'يرجى وصف الخدمة المطلوبة بالتفصيل (10 أحرف على الأقل)'
        : 'Veuillez décrire le besoin (minimum 10 caractères, maximum 600).';
  }

  if (!input.preferredDate || input.preferredDate.trim().length < 8) {
    errors.preferredDate =
      lang === 'ar'
        ? 'يرجى اختيار تاريخ التدخل المفضل'
        : 'Veuillez choisir une date souhaitée.';
  }

  if (
    input.preferredTimeSlot !== undefined &&
    !TIME_SLOTS.includes(input.preferredTimeSlot as TimeSlot)
  ) {
    errors.preferredTimeSlot =
      lang === 'ar'
        ? 'يرجى اختيار الفترة الزمنية المفضلة'
        : 'Veuillez sélectionner un créneau horaire.';
  }

  if (
    input.paymentMethod !== undefined &&
    input.paymentMethod !== 'cash_on_completion' &&
    input.paymentMethod !== 'cmi_escrow'
  ) {
    errors.paymentMethod =
      lang === 'ar'
        ? 'يرجى اختيار طريقة الدفع'
        : 'Veuillez choisir un mode de paiement valide.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedPhone,
  };
}

const VALID_DISPUTE_TRANSITIONS: Record<DisputeStatus, DisputeStatus[]> = {
  open: ['under_review', 'waiting_for_client', 'waiting_for_provider', 'resolved', 'closed'],
  under_review: ['waiting_for_client', 'waiting_for_provider', 'resolved', 'closed'],
  waiting_for_client: ['under_review', 'resolved', 'closed'],
  waiting_for_provider: ['under_review', 'resolved', 'closed'],
  resolved: ['closed'],
  closed: [],
};

export function canTransitionDisputeStatus(from: DisputeStatus, to: DisputeStatus): boolean {
  return VALID_DISPUTE_TRANSITIONS[from]?.includes(to) ?? false;
}

export function validateDisputeInput(
  input: {
    bookingId: string;
    reason: string;
    description: string;
    evidenceUrls?: string[];
  },
  lang: LanguageCode
): { valid: boolean; errors: Partial<Record<'bookingId' | 'reason' | 'description', string>> } {
  const errors: Partial<Record<'bookingId' | 'reason' | 'description', string>> = {};
  if (!input.bookingId || !UID_REGEX.test(input.bookingId)) {
    errors.bookingId =
      lang === 'ar' ? 'يرجى اختيار حجز صالح.' : 'Veuillez sélectionner une réservation valide.';
  }
  if (!DISPUTE_REASONS.includes(input.reason as DisputeReason)) {
    errors.reason =
      lang === 'ar' ? 'يرجى اختيار سبب النزاع.' : 'Veuillez sélectionner un motif de litige.';
  }
  const desc = input.description.trim();
  if (desc.length < 15 || desc.length > 1000) {
    errors.description =
      lang === 'ar'
        ? 'يرجى شرح تفاصيل النزاع (بين 15 و 1000 حرف).'
        : 'Veuillez expliquer le litige en détail (entre 15 et 1000 caractères).';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateProviderServiceInput(
  input: {
    titleFr: string;
    descriptionFr: string;
    category: string;
    pricingModel: string;
    priceMad: number;
    calloutFeeMad: number;
    estimatedDurationMinutes: number;
  },
  lang: LanguageCode
): {
  valid: boolean;
  errors: Partial<
    Record<
      'titleFr' | 'descriptionFr' | 'category' | 'pricingModel' | 'priceMad' | 'calloutFeeMad' | 'estimatedDurationMinutes',
      string
    >
  >;
} {
  const isAr = lang === 'ar';
  const errors: Partial<
    Record<
      'titleFr' | 'descriptionFr' | 'category' | 'pricingModel' | 'priceMad' | 'calloutFeeMad' | 'estimatedDurationMinutes',
      string
    >
  > = {};

  if (input.titleFr.trim().length < 4 || input.titleFr.trim().length > 100) {
    errors.titleFr = isAr
      ? 'عنوان الخدمة يجب أن يتكون من 4 إلى 100 حرف.'
      : 'Le titre du service doit contenir entre 4 et 100 caractères.';
  }
  if (input.descriptionFr.trim().length < 10 || input.descriptionFr.trim().length > 500) {
    errors.descriptionFr = isAr
      ? 'وصف الخدمة يجب أن يتكون من 10 إلى 500 حرف.'
      : 'La description doit contenir entre 10 et 500 caractères.';
  }
  if (!SERVICE_CATEGORIES.includes(input.category as ServiceCategory)) {
    errors.category = isAr ? 'يرجى اختيار فئة صالحة.' : 'Veuillez sélectionner une catégorie valide.';
  }
  if (!SERVICE_PRICING_MODELS.includes(input.pricingModel as ServicePricingModel)) {
    errors.pricingModel = isAr
      ? 'يرجى اختيار نموذج تسعير صالح.'
      : 'Veuillez sélectionner un modèle de tarification valide.';
  }
  const price = Math.round(Number(input.priceMad));
  if (
    input.pricingModel !== 'quote_required' &&
    (Number.isNaN(price) || price < 30 || price > 100000)
  ) {
    errors.priceMad = isAr
      ? 'السعر يجب أن يكون بين 30 و 100000 د.م.'
      : 'Le tarif doit être compris entre 30 DH et 100 000 DH.';
  }
  const callout = Math.round(Number(input.calloutFeeMad));
  if (Number.isNaN(callout) || callout < 0 || callout > 10000) {
    errors.calloutFeeMad = isAr
      ? 'واجب التنقل غير صالح (0 إلى 10000 د.م.).'
      : 'Frais de déplacement invalides (0 à 10 000 DH).';
  }
  const dur = Math.round(Number(input.estimatedDurationMinutes));
  if (Number.isNaN(dur) || dur < 15 || dur > 1440) {
    errors.estimatedDurationMinutes = isAr
      ? 'المدة التقديرية يجب أن تكون بين 15 و 1440 دقيقة.'
      : 'La durée estimée doit être comprise entre 15 et 1440 minutes.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateJobPostInput(
  input: {
    clientName: string;
    clientPhone: string;
    title: string;
    category: string;
    city: string;
    neighborhood: string;
    description: string;
    budgetMad: number;
    preferredDate: string;
    preferredTimeSlot: string;
  },
  lang: LanguageCode
): JobPostValidationResult {
  const isAr = lang === 'ar';
  const errors: JobPostValidationResult['errors'] = {};
  const normalizedPhone = normalizeMoroccanPhone(input.clientPhone.trim());

  if (input.clientName.trim().length < MIN_NAME_LEN || input.clientName.trim().length > MAX_NAME_LEN) {
    errors.clientName = isAr
      ? 'يرجى إدخال اسمك الكامل (حرفين على الأقل).'
      : 'Veuillez saisir votre nom complet (2 à 80 caractères).';
  }
  if (!PHONE_REGEX.test(normalizedPhone)) {
    errors.clientPhone = isAr
      ? 'رقم الهاتف المغربي غير صالح (مثال: +212661234567).'
      : 'Numéro marocain invalide (ex: +212661234567 ou 0661234567).';
  }
  if (input.title.trim().length < 5 || input.title.trim().length > 120) {
    errors.title = isAr
      ? 'عنوان الطلب يجب أن يتكون من 5 إلى 120 حرفاً.'
      : 'Le titre de l’annonce doit contenir entre 5 et 120 caractères.';
  }
  if (!SERVICE_CATEGORIES.includes(input.category as ServiceCategory)) {
    errors.category = isAr ? 'يرجى اختيار التخصص المطلوب.' : 'Veuillez choisir une catégorie métier.';
  }
  if (!MOROCCAN_CITIES.includes(input.city as MoroccanCity)) {
    errors.city = isAr ? 'يرجى اختيار المدينة.' : 'Veuillez sélectionner une ville.';
  }
  if (
    input.neighborhood.trim().length < MIN_NEIGHBORHOOD_LEN ||
    input.neighborhood.trim().length > MAX_NEIGHBORHOOD_LEN
  ) {
    errors.neighborhood = isAr
      ? 'يرجى تحديد الحي السكني.'
      : 'Veuillez indiquer votre quartier (2 à 80 caractères).';
  }
  if (input.description.trim().length < 15 || input.description.trim().length > 800) {
    errors.description = isAr
      ? 'يرجى وصف تفاصيل الخدمة المطلوبة (15 حرفاً على الأقل).'
      : 'Décrivez votre besoin en détail (15 à 800 caractères).';
  }
  const roundedBudget = Math.round(Number(input.budgetMad));
  if (Number.isNaN(roundedBudget) || roundedBudget < 50 || roundedBudget > 100000) {
    errors.budgetMad = isAr
      ? 'الميزانية التقديرية يجب أن تكون بين 50 و 100000 د.م.'
      : 'Le budget estimé doit être compris entre 50 DH et 100 000 DH.';
  }
  if (!input.preferredDate || input.preferredDate.trim().length < 8) {
    errors.preferredDate = isAr ? 'يرجى اختيار التاريخ المفضل.' : 'Veuillez choisir une date souhaitée.';
  }
  if (!TIME_SLOTS.includes(input.preferredTimeSlot as TimeSlot)) {
    errors.preferredTimeSlot = isAr ? 'يرجى اختيار الفترة الزمنية.' : 'Veuillez choisir un créneau horaire.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedPhone,
  };
}

export function validateJobProposalInput(
  input: {
    proposedPriceMad: number;
    estimatedDuration: string;
    message: string;
  },
  lang: LanguageCode
): {
  valid: boolean;
  errors: Partial<Record<'proposedPriceMad' | 'estimatedDuration' | 'message', string>>;
} {
  const isAr = lang === 'ar';
  const errors: Partial<Record<'proposedPriceMad' | 'estimatedDuration' | 'message', string>> = {};
  const roundedPrice = Math.round(Number(input.proposedPriceMad));
  if (Number.isNaN(roundedPrice) || roundedPrice < 50 || roundedPrice > 100000) {
    errors.proposedPriceMad = isAr
      ? 'السعر المقترح يجب أن يكون بين 50 و 100000 د.م.'
      : 'Le tarif proposé doit être compris entre 50 DH et 100 000 DH.';
  }
  if (input.estimatedDuration.trim().length < 2 || input.estimatedDuration.trim().length > 64) {
    errors.estimatedDuration = isAr
      ? 'يرجى تحديد مدة الإنجاز أو موعد التدخل.'
      : 'Indiquez la durée estimée ou votre disponibilité (2 à 64 caractères).';
  }
  if (input.message.trim().length < 10 || input.message.trim().length > 500) {
    errors.message = isAr
      ? 'يرجى كتابة رسالة واضحة للزبون (10 أحرف على الأقل).'
      : 'Écrivez un message clair pour le client (10 à 500 caractères).';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
