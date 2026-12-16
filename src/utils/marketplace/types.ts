import type { CatalogSystemConfig } from '../../types/admin.ts';

export type LanguageCode = 'fr' | 'ar';
export type UserRole = 'client' | 'provider' | 'both';
export const CLIENT_SEGMENTS = ['household', 'airbnb_host', 'syndic', 'business'] as const;
export type ClientSegment = (typeof CLIENT_SEGMENTS)[number];
export type MoroccanCity = 'Casablanca' | 'Rabat' | 'Marrakech' | 'Tangier' | 'Fes' | 'Agadir';
export type ServiceCategory =
  | 'Plomberie'
  | 'Électricité'
  | 'Peinture'
  | 'Soutien Scolaire'
  | 'Ménage'
  | 'Climatisation'
  | 'Menuiserie'
  | 'Serrurerie'
  | 'Électroménager'
  | 'Jardinage'
  | 'Déménagement'
  | 'Maçonnerie';

export type BookingStatus =
  | 'pending'
  | 'accepted'
  | 'in_progress'
  | 'completed'
  | 'reviewed'
  | 'cancelled';

export type PaymentMethod = 'cash_on_completion' | 'cmi_escrow';
export type PaymentStatus =
  | 'unpaid_cod'
  | 'escrow_held'
  | 'paid'
  | 'refunded'
  | 'disputed_split';

export type TimeSlot = '09:00 - 12:00' | '14:00 - 17:00' | '18:00 - 20:00';

export const TIME_SLOTS: TimeSlot[] = [
  '09:00 - 12:00',
  '14:00 - 17:00',
  '18:00 - 20:00',
];

export const MOROCCAN_CITIES: MoroccanCity[] = [
  'Casablanca',
  'Rabat',
  'Tangier',
  'Marrakech',
  'Fes',
  'Agadir',
];

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  'Plomberie',
  'Électricité',
  'Peinture',
  'Soutien Scolaire',
  'Ménage',
  'Climatisation',
  'Menuiserie',
  'Serrurerie',
  'Électroménager',
  'Jardinage',
  'Déménagement',
  'Maçonnerie',
];

export const DEFAULT_CATEGORY_IMAGE: Record<ServiceCategory, string> = {
  Plomberie: '/src/assets/images/service_plumbing_repair_1794980477189.jpg',
  Électricité: '/src/assets/images/service_electrical_smart_1794980478001.jpg',
  Peinture: '/src/assets/images/service_home_painting_1794980476260.jpg',
  'Soutien Scolaire': '/src/assets/images/service_tutoring.jpg',
  Ménage: '/src/assets/images/service_home_cleaning.jpg',
  Climatisation: '/src/assets/images/service_ac_hvac.jpg',
  Menuiserie: '/src/assets/images/hero_moroccan_craftsman_1794980476857.jpg',
  Serrurerie: '/src/assets/images/service_plumbing_repair_1794980477189.jpg',
  Électroménager: '/src/assets/images/service_electrical_smart_1794980478001.jpg',
  Jardinage: '/src/assets/images/service_home_cleaning.jpg',
  Déménagement: '/src/assets/images/hero_moroccan_craftsman_1794980476857.jpg',
  Maçonnerie: '/src/assets/images/service_home_painting_1794980476260.jpg',
};

// City center reference coordinates for geolocation fallback / city switching
export const CITY_COORDINATES: Record<
  MoroccanCity,
  { lat: number; lng: number; labelFr: string; labelAr: string }
> = {
  Casablanca: {
    lat: 33.5883,
    lng: -7.6325,
    labelFr: 'Casablanca — Maârif',
    labelAr: 'الدار البيضاء — المعاريف',
  },
  Rabat: {
    lat: 33.9985,
    lng: -6.8479,
    labelFr: 'Rabat — Agdal',
    labelAr: 'الرباط — أكدال',
  },
  Tangier: {
    lat: 35.7767,
    lng: -5.8039,
    labelFr: 'Tanger — Malabata',
    labelAr: 'طنجة — مالاباطا',
  },
  Marrakech: {
    lat: 31.6342,
    lng: -8.0128,
    labelFr: 'Marrakech — Guéliz',
    labelAr: 'مراكش — جيليز',
  },
  Fes: {
    lat: 34.0331,
    lng: -5.0003,
    labelFr: 'Fès — Champ de Course',
    labelAr: 'فاس — وسط المدينة',
  },
  Agadir: {
    lat: 30.4202,
    lng: -9.5982,
    labelFr: 'Agadir — Talborjt',
    labelAr: 'أكادير — تالبرجت',
  },
};

// Blueprint validation constants synced with firebase-blueprint.json & firestore.rules
export const PHONE_REGEX = /^\+212[5-7][0-9]{8}$/;
export const UID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const MIN_NAME_LEN = 2;
export const MAX_NAME_LEN = 80;
export const MIN_NEIGHBORHOOD_LEN = 2;
export const MAX_NEIGHBORHOOD_LEN = 80;
export const MAX_BIO_LEN = 500;
export const MIN_DESC_LEN = 10;
export const MAX_DESC_LEN = 600;

export interface UserProfileRecord {
  uid: string;
  role: UserRole;
  fullName: string;
  phone: string;
  city: MoroccanCity;
  neighborhood: string;
  languagePref: LanguageCode;
  clientSegment?: ClientSegment;
  verifiedBadge: boolean;
  specialty?: ServiceCategory | 'none';
  hourlyRateMad?: number;
  bio?: string;
  accountStatus?: 'active' | 'suspended';
  termsAcceptedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProviderLocation {
  lat: number;
  lng: number;
  city: MoroccanCity;
  quartier: string;
  quartierAr?: string;
}

export interface ProviderReview {
  id: string;
  authorName: string;
  quartier: string;
  rating: number;
  date: string;
  commentFr: string;
  commentAr: string;
  photoUrls?: string[];
}

export interface ProviderPortfolioItem {
  id: string;
  imageUrl: string;
  beforeImageUrl?: string;
  caption?: string;
  quartier?: string;
  kind: 'work' | 'before_after';
}

export interface VettedProvider {
  uid: string;
  id: string;
  fullNameFr: string;
  fullNameAr: string;
  category: ServiceCategory;
  bioFr: string;
  bioAr: string;
  hourlyRateMAD: number;
  fixedVisitFeeMAD: number;
  experienceYears: number;
  skills: string[];
  skillsAr: string[];
  portfolioImages: string[];
  portfolioGallery?: ProviderPortfolioItem[];
  ratingAvg: number;
  reviewCount: number;
  isAvailableNow: boolean;
  verifiedBadge: boolean;
  cinVerified: boolean;
  cinStatus?: 'not_submitted' | 'pending' | 'verified' | 'rejected';
  ofpptVerified?: boolean;
  cinRejectionReason?: string;
  cinRejectionNote?: string;
  cinNumberMasked: string;
  diplomaFr: string;
  diplomaAr: string;
  completedJobs: number;
  responseMinutes?: number | null;
  phone: string;
  phoneMasked?: string;
  whatsappAlertsOptIn?: boolean;
  serviceNeighborhoods?: string[];
  serviceRadiusKm?: number;
  location: ProviderLocation;
  reviews: ProviderReview[];
  distanceKm?: number | null;
}

export interface ReviewCategoryBreakdown {
  punctuality?: number;
  quality?: number;
  value?: number;
}

export type RevisedQuoteStatus = 'pending' | 'approved' | 'declined';

export interface RevisedQuoteRecord {
  laborMad: number;
  materialsMad: number;
  totalMad: number;
  note: string;
  status: RevisedQuoteStatus;
  submittedAtIso: string;
  respondedAtIso?: string;
}

export interface QuoteAgreementRecord {
  agreementRef: string;
  jobId: string;
  jobRef: string;
  proposalId: string;
  laborMad: number;
  materialsMad: number;
  totalMad: number;
  arrivalDate: string;
  arrivalTimeSlot: TimeSlot;
  arrivalWindowLabel: string;
  acceptedAtIso: string;
  clientId: string;
  providerId: string;
}

export interface BookingRecord {
  id: string;
  bookingRef: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  providerId: string;
  providerName: string;
  providerPhone: string;
  category: ServiceCategory;
  serviceType: string;
  selectedServiceId?: string;
  selectedServicePricingModel?: 'fixed' | 'hourly' | 'quote_required';
  city: MoroccanCity;
  neighborhood: string;
  addressPin: string;
  description: string;
  problemPhotoUrl?: string;
  preferredDate: string;
  preferredTimeSlot: TimeSlot;
  paymentMethod: PaymentMethod;
  paymentStatus?: PaymentStatus;
  estimatedMad: number;
  quoteAgreement?: QuoteAgreementRecord;
  revisedQuote?: RevisedQuoteRecord;
  providerPayoutMad?: number;
  platformFeeMad?: number;
  refundedClientMad?: number;
  status: BookingStatus;
  cancellationReason?: string;
  cancelledBy?: 'client' | 'provider' | 'admin';
  rescheduleNote?: string;
  reviewRating?: number;
  reviewComment?: string;
  reviewCategories?: ReviewCategoryBreakdown;
  createdAtIso: string;
  createdAtMs?: number;
}

export type ServiceRequestRecord = BookingRecord;

export interface ChatMessageRecord {
  id: string;
  bookingId: string;
  clientId: string;
  providerId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  photoUrl?: string;
  createdAtIso: string;
}

export interface EscrowSplitBreakdown {
  totalMad: number;
  platformFeeMad: number;
  providerPayoutMad: number;
  refundedClientMad: number;
}

export interface ProfileValidationResult {
  valid: boolean;
  errors: Partial<
    Record<
      'fullName' | 'phone' | 'city' | 'neighborhood' | 'role' | 'bio' | 'hourlyRateMad',
      string
    >
  >;
  normalizedPhone: string;
}

export interface RequestValidationResult {
  valid: boolean;
  errors: Partial<
    Record<
      | 'clientName'
      | 'clientPhone'
      | 'serviceType'
      | 'neighborhood'
      | 'addressPin'
      | 'description'
      | 'preferredDate'
      | 'preferredTimeSlot'
      | 'paymentMethod',
      string
    >
  >;
  normalizedPhone: string;
}

export type ProviderSortOption =
  | 'recommended'
  | 'rating_desc'
  | 'price_asc'
  | 'price_desc'
  | 'experience_desc'
  | 'distance_asc';

export interface ProviderFilterOptions {
  city: MoroccanCity | 'ALL';
  category: ServiceCategory | 'ALL';
  quartier?: string;
  maxHourlyRateMAD?: number;
  searchQuery: string;
  verifiedOnly: boolean;
  availableNowOnly?: boolean;
  favoritesOnly?: boolean;
  favoriteIds?: ReadonlySet<string> | string[];
  sortBy?: ProviderSortOption;
  userCoords?: { lat: number; lng: number } | null;
  nearMeActive?: boolean;
  catalog?: CatalogSystemConfig | null;
}

// --- Client Open Job Board & Maâlem Proposal Contracts ---

export type JobUrgency = 'urgent' | 'this_week' | 'flexible';
export type JobPostStatus = 'open' | 'assigned' | 'closed' | 'cancelled';
export type ProposalStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn';

export interface JobPostRecord {
  id: string;
  jobRef: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  clientPhoneMasked?: string;
  clientSegment?: ClientSegment;
  title: string;
  category: ServiceCategory;
  city: MoroccanCity;
  neighborhood: string;
  description: string;
  budgetMad: number;
  urgency: JobUrgency;
  preferredDate: string;
  preferredTimeSlot: TimeSlot;
  problemPhotoUrl?: string;
  problemPhotoUrls?: string[];
  status: JobPostStatus;
  proposalCount: number;
  assignedProviderId?: string;
  assignedProviderName?: string;
  assignedBookingId?: string;
  createdAtIso: string;
  createdAtMs?: number;
}

export interface JobProposalRecord {
  id: string;
  jobId: string;
  clientId: string;
  providerId: string;
  providerName: string;
  providerPhone: string;
  providerCategory: ServiceCategory;
  providerCity: MoroccanCity;
  providerRating: number;
  providerVerified: boolean;
  proposedPriceMad: number;
  laborCostMad?: number;
  materialsCostMad?: number;
  arrivalDate?: string;
  arrivalTimeSlot?: TimeSlot;
  validUntilIso?: string;
  warrantyNote?: string;
  estimatedDuration: string;
  message: string;
  status: ProposalStatus;
  createdAtIso: string;
  createdAtMs?: number;
}

export interface BookingTimelineEntry {
  status: BookingStatus;
  atIso: string;
  note?: string;
}

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export const WEEKDAY_KEYS: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export interface DayAvailability {
  enabled: boolean;
  slots: TimeSlot[];
}

export interface OperatingHoursRange {
  startHour: number;
  endHour: number;
}

export interface ProviderWeeklySchedule {
  uid: string;
  days: Record<WeekdayKey, DayAvailability>;
  operatingHours?: OperatingHoursRange;
  blockedDates: string[];
  acceptsUrgentSameDay: boolean;
  updatedAtIso?: string;
}

export type ProviderAvailabilitySchedule = ProviderWeeklySchedule;

// --- Messaging Inbox & Notifications Contracts ---

export interface ConversationMetadataRecord {
  bookingId: string;
  clientId: string;
  providerId: string;
  lastMessageText: string;
  lastSenderId: string;
  lastMessageAtMs: number;
  clientLastReadAtMs?: number;
  providerLastReadAtMs?: number;
  blockedByUid?: string;
}

export type NotificationType =
  | 'booking_created'
  | 'booking_status'
  | 'quote_received'
  | 'quote_accepted'
  | 'quote_rejected'
  | 'lead_alert'
  | 'lead_unlocked'
  | 'message_received'
  | 'review_received'
  | 'dispute_opened'
  | 'dispute_resolved'
  | 'kyc_updated'
  | 'system';

export interface ProviderEarningsBreakdown {
  cashCollectedDirectlyMad: number;
  platformSettledEscrowMad: number;
  escrowHeldMad: number;
  pendingWithdrawalsMad: number;
  approvedWithdrawalsMad: number;
  platformHeldWithdrawableMad: number;
  hasPendingWithdrawal: boolean;
  canRequestWithdrawal: boolean;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  actorId: string;
  type: NotificationType;
  titleFr: string;
  titleAr: string;
  bodyFr: string;
  bodyAr: string;
  linkPath: string;
  isRead: boolean;
  createdAtIso: string;
}

export interface NotificationPreferencesRecord {
  uid: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsWhatsAppEnabled: boolean;
  bookingUpdates: boolean;
  quotationUpdates: boolean;
  chatMessages: boolean;
  marketingUpdates: boolean;
}

// --- Structured Disputes & Review Moderation Contracts ---

export type DisputeStatus =
  | 'open'
  | 'under_review'
  | 'waiting_for_client'
  | 'waiting_for_provider'
  | 'resolved'
  | 'closed';

export type DisputeReason =
  | 'quality_issue'
  | 'no_show'
  | 'pricing_mismatch'
  | 'property_damage'
  | 'payment_issue'
  | 'other';

export const DISPUTE_REASONS: DisputeReason[] = [
  'quality_issue',
  'no_show',
  'pricing_mismatch',
  'property_damage',
  'payment_issue',
  'other',
];

export interface DisputeRecord {
  id: string;
  bookingId: string;
  bookingRef: string;
  clientId: string;
  providerId: string;
  openedByUid: string;
  openedByRole: 'client' | 'provider';
  reason: DisputeReason;
  description: string;
  evidenceUrls: string[];
  status: DisputeStatus;
  resolutionSummary?: string;
  resolvedByUid?: string;
  createdAtIso: string;
  updatedAtIso?: string;
}

export const CATEGORY_SUGGESTED_SKILLS: Record<ServiceCategory, string[]> = {
  Plomberie: [
    'Détection de fuite sans casse',
    'Chauffe-eau gaz & électrique',
    'Robinetterie & sanitaires',
    'Débouchage canalisations',
    'Surpresseurs & pompes',
  ],
  Électricité: [
    'Tableaux électriques Schneider',
    'Dépannage court-circuit',
    'Éclairage LED & spots',
    'Interphonie & domotique',
    'Câblage réseau RJ45',
  ],
  Peinture: [
    'Peinture acrylique sans odeur',
    'Enduit lisse & ponçage',
    'Traitement anti-humidité',
    'Stucco & Khayal moderne',
    'Façades & boiseries',
  ],
  'Soutien Scolaire': [
    'Mathématiques BIOF & Mission',
    'Physique-Chimie Lycée',
    'Préparation Baccalauréat',
    'Français & Anglais',
    'Aide aux devoirs Primaire/Collège',
  ],
  Ménage: [
    'Ménage résidentiel complet',
    'Nettoyage vapeur salons marocains',
    'Fin de chantier',
    'Nettoyage tapis & canapés',
    'Lavage vitres & terrasses',
  ],
  Climatisation: [
    'Installation Split Inverter',
    'Recharge gaz R32 / R410A',
    'Nettoyage & désinfection clim',
    'Climatisation gainable',
    'Dépannage carte électronique',
  ],
  Menuiserie: [
    'Portes & placards bois sur mesure',
    'Menuiserie aluminium & PVC',
    'Cuisines équipées',
    'Réparation volets roulants',
    'Parquet & habillage mural',
  ],
  Serrurerie: [
    'Ouverture porte claquée 24/7',
    'Changement cylindre haute sécurité',
    'Serrure multipoints & blindage',
    'Ferronnerie & grilles de protection',
    'Reproduction & dépannage serrures',
  ],
  Électroménager: [
    'Réparation machine à laver',
    'Dépannage réfrigérateur & congélateur',
    'Four, plaque & hotte de cuisine',
    'Lave-vaisselle toutes marques',
    'Diagnostic carte électronique',
  ],
  Jardinage: [
    'Taille haies, palmiers & arbustes',
    'Entretien pelouse & gazon',
    'Installation arrosage automatique',
    'Création espaces verts & terrasses',
    'Traitement phytosanitaire',
  ],
  Déménagement: [
    'Déménagement appartement & villa',
    'Emballage & protection meubles',
    'Montage / démontage mobilier',
    'Transport national inter-villes',
    'Camion capitonné avec équipe',
  ],
  Maçonnerie: [
    'Pose carrelage, zellige & marbre',
    'Plâtre, faux plafond & gypse',
    'Étanchéité terrasse & toiture',
    'Rénovation salle de bain & cuisine',
    'Cloisons, enduits & gros œuvre',
  ],
};

// --- Provider Services Catalog & Private KYC Verification Contracts ---

export type ServicePricingModel =
  | 'fixed'
  | 'hourly'
  | 'starting_from'
  | 'quote_required'
  | 'callout_plus_work';

export const SERVICE_PRICING_MODELS: ServicePricingModel[] = [
  'fixed',
  'hourly',
  'starting_from',
  'quote_required',
  'callout_plus_work',
];

export interface ProviderServiceRecord {
  id: string;
  providerId: string;
  category: ServiceCategory;
  titleFr: string;
  titleAr: string;
  descriptionFr: string;
  descriptionAr: string;
  pricingModel: ServicePricingModel;
  priceMad: number;
  calloutFeeMad: number;
  estimatedDurationMinutes: number;
  isActive: boolean;
  createdAtIso: string;
}

export type ProviderServiceItem = ProviderServiceRecord;

export type KycVerificationStatus =
  | 'not_submitted'
  | 'submitted'
  | 'under_review'
  | 'verified'
  | 'rejected'
  | 'resubmission_required';

export interface ProviderKycDocumentRecord {
  uid: string;
  cinNumberMasked: string;
  cinFrontUrl: string;
  cinBackUrl: string;
  certificateUrl?: string;
  businessLicenseUrl?: string;
  status: KycVerificationStatus;
  rejectionReason?: string;
  reviewedByUid?: string;
  submittedAtIso?: string;
  reviewedAtIso?: string;
}

export interface JobPostValidationResult {
  valid: boolean;
  errors: Partial<
    Record<
      | 'clientName'
      | 'clientPhone'
      | 'title'
      | 'category'
      | 'city'
      | 'neighborhood'
      | 'description'
      | 'budgetMad'
      | 'preferredDate'
      | 'preferredTimeSlot',
      string
    >
  >;
  normalizedPhone: string;
}

export interface JobPostFilterOptions {
  category: ServiceCategory | 'ALL';
  city: MoroccanCity | 'ALL';
  quartier?: string;
  urgency: JobUrgency | 'ALL';
  searchQuery: string;
}

export interface AcceptedProposalBookingBundle {
  bookingFields: {
    bookingRef: string;
    clientId: string;
    clientName: string;
    clientPhone: string;
    providerId: string;
    providerName: string;
    providerPhone: string;
    category: ServiceCategory;
    serviceType: string;
    city: MoroccanCity;
    neighborhood: string;
    addressPin: string;
    description: string;
    problemPhotoUrl?: string;
    preferredDate: string;
    preferredTimeSlot: TimeSlot;
    paymentMethod: 'cash_on_completion';
    paymentStatus: 'unpaid_cod';
    estimatedMad: number;
    quoteAgreement: QuoteAgreementRecord;
    status: 'pending';
  };
  assignedProviderName: string;
  preferredDate: string;
  preferredTimeSlot: TimeSlot;
  quoteAgreement: QuoteAgreementRecord;
}
