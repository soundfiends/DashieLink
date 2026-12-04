/**
 * Supported short-link status values.
 */
export type LinkStatus =
	"active" | "inactive" | "expired" | "trashed" | "paused" | "archived";

/**
 * Link-list sort fields accepted by the API.
 */
export type LinksSortBy =
	| "createdAt"
	| "updatedAt"
	| "clicks"
	| "uniqueClicks"
	| "alias"
	| "title"
	| "health";

/**
 * Link-list sort directions accepted by the API.
 */
export type LinksSortOrder = "asc" | "desc";

/**
 * Explicit health check status values.
 */
export type LinkHealthStatus =
	| "healthy"
	| "slow"
	| "unreachable"
	| "dns_error"
	| "tls_error"
	| "timeout"
	| "http_error"
	| "redirect_loop"
	| "ssrf_blocked";

/**
 * Single destination health inspection snapshot.
 */
export interface LinkHealth {
	status: LinkHealthStatus;
	checkedAt: string | null;
	responseCode: number | null;
	responseTimeMs: number | null;
	errorMessage: string | null;
	redirectCount: number;
}

/**
 * Canonical short-link record returned by URL endpoints.
 */
/** DashieLink: one region targeting rule. */
export interface GeoRule {
	/** ISO 3166-1 alpha-2 country code, e.g. AU. */
	country: string;
	/** Optional state/region code or name, e.g. VIC. */
	region?: string;
	/** Optional city name, e.g. Melbourne. */
	city?: string;
	/** Destination for matching visitors. */
	url: string;
	/** DashieLink: also match visitors within this many km of the city (0 = exact city only). */
	radius?: number;
	/** City coordinates (set by the server when radius > 0). */
	lat?: number;
	lng?: number;
}

/** DashieLink: a tag attached to a link. */
export interface LinkTag {
	id: string;
	name: string;
	/** Colour key (e.g. "blue") or a #rrggbb brand colour. */
	color: string;
	/** DashieLink: brand the tag belongs to. */
	brandId?: string | null;
	brandName?: string | null;
}

/** DashieLink: the person who created a link (no email). */
export interface LinkCreator {
	id: string;
	name: string;
	username?: string;
	firstName?: string;
	lastName?: string;
	avatarUrl?: string | null;
}

/** DashieLink: a brand, shown as a link folder. */
export interface LinkBrand {
	id: string;
	name: string;
	/** #rrggbb */
	color: string;
	linkCount?: number;
}

export interface LinkRecord {
	id: string;
	/** DashieLink: short domain ID. */
	domainId?: string | null;
	/** DashieLink: tags on the link. */
	tags?: LinkTag[] | null;
	/** DashieLink: brand folder ID (null = not in a folder). */
	folderId?: string | null;
	/** DashieLink: creator's name and avatar (null if their account was removed). */
	createdBy?: LinkCreator | null;
	/** DashieLink: where an imported link came from (e.g. "dub"); shown instead of a creator. */
	importSource?: string | null;
	/** DashieLink: region targeting rules. */
	geoRules?: GeoRule[] | null;
	userId?: string | null;
	destinationUrl: string;
	alias?: string | null;
	shortCode?: string | null;
	shortUrl?: string | null;
	title?: string | null;
	domain?: string | { domain?: string; name?: string } | null;
	socialPreview?: {
		title?: string | null;
		description?: string | null;
		imageUrl?: string | null;
		externalImageUrl?: string | null;
	} | null;
	status?: LinkStatus | null;
	clicks?: number | null;
	/** DashieLink: clicks imported from another service (included in clicks). */
	importedClicks?: number | null;
	uniqueClicks?: number | null;
	utmSource?: string | null;
	utmMedium?: string | null;
	utmCampaign?: string | null;
	utmTerm?: string | null;
	utmContent?: string | null;
	createdAt?: string | null;
	updatedAt?: string | null;
	expiresAt?: string | null;
	hasPassword?: boolean;
	health?: LinkHealth | null;
}

/**
 * Pagination metadata returned by list endpoints.
 */
export interface LinksMeta {
	page: number;
	limit: number;
	totalItems: number;
	totalPages: number;
	totalClicks: number;
	uniqueClicks: number;
	activeLinks: number;
	trashedLinks?: number;
	expiredLinks?: number;
	lastPeriodTotalClicks?: number;
	lastPeriodUniqueClicks?: number;
}

/**
 * Endpoint response returned by the links list route.
 */
export interface GetUrlsResponse {
	data?: {
		items?: LinkRecord[];
		meta?: LinksMeta;
	};
}

export type UrlsListResponse = GetUrlsResponse;

/**
 * Endpoint response returned by the links export route.
 */
export interface UrlExportResponse {
	data?: {
		items?: LinkRecord[];
	};
}

/**
 * Request body used to update an existing short link.
 */
export interface UpdateUrlPayload {
	id: string;
	/** DashieLink: region targeting rules (replaces existing). */
	geoRules?: GeoRule[];
	utmSource?: string;
	utmMedium?: string;
	utmCampaign?: string;
	utmTerm?: string;
	utmContent?: string;
	/** DashieLink: replace the link's tags (IDs or names). */
	tagIds?: string[];
	/** DashieLink: brand folder ID ("" = no folder). */
	folderId?: string;
	/** DashieLink: move the link to another short domain (ID or hostname). */
	domain?: string;
	alias?: string;
	title?: string;
	status: LinkStatus;
	destinationUrl?: string;
	expiresAt: string | null;
	socialTitle?: string;
	socialDescription?: string;
	socialImageFile?: File | null;
	socialImageUrl?: string | null;
	removeSocialImage?: boolean;
	clearPassword?: boolean;
	password?: string;
}

/**
 * Request body used to create a short link.
 */
export interface CreateUrlPayload {
	destinationUrl: string;
	/** DashieLink: region targeting rules. */
	geoRules?: GeoRule[];
	/** DashieLink: tag IDs (or names). */
	tagIds?: string[];
	/** DashieLink: brand folder ID ("" = no folder; omit to file by tag). */
	folderId?: string;
	alias?: string;
	/** DashieLink: short domain ID or hostname (defaults to the user's default). */
	domain?: string;
	title?: string;
	status?: LinkStatus;
	socialTitle?: string;
	socialDescription?: string;
	socialImageFile?: File | null;
	socialImageUrl?: string | null;
	password?: string;
	expiresAt?: string | null;
	utmSource?: string;
	utmMedium?: string;
	utmCampaign?: string;
	utmTerm?: string;
	utmContent?: string;
}

/**
 * Endpoint response returned after creating a short link.
 */
export interface CreateUrlResponse {
	data?: LinkRecord;
}

/**
 * Endpoint response returned after manual link health check.
 */
export interface CheckLinkHealthResponse {
	data?: LinkHealth;
	message?: string;
}
