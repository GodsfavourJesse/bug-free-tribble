import { env } from "../../../config/env.ts";

export type VehicleProvider =
    | "auto_dev"
    | "karmass"
    | "manual";

export interface ExternalVehicleOption {
    value: string;
    label: string;
    source: VehicleProvider;
}

interface VehicleCatalogue {
    [make: string]: string[];
}

interface CacheEntry<T> {
    value: T;
    expiresAt: number;
}

interface AutoDevExampleResponse {
    data?: string[];
}

interface AutoDevBulkResult {
    vin?: string;
    statusCode?: number;
    trim?: string | null;
    trims?: string[];
}

interface AutoDevBulkResponse {
    results?: AutoDevBulkResult[];
}

interface AutoDevVariantResponse {
    trim?: string | null;
    trims?: string[];
}

class VehicleProviderError extends Error {
    constructor(
        message: string,
        public readonly provider: string,
        public readonly status?: number,
        public readonly code?: string,
    ) {
        super(message);
        this.name = "VehicleProviderError";
    }
}

const AUTO_DEV_V1_BASE_URL =
    "https://auto.dev/api";

const AUTO_DEV_V2_BASE_URL =
    "https://api.auto.dev";

const CATALOGUE_CACHE_TTL_MS =
    12 * 60 * 60 * 1000;

const VARIANT_CACHE_TTL_MS =
    7 * 24 * 60 * 60 * 1000;

const EMPTY_VARIANT_CACHE_TTL_MS =
    60 * 60 * 1000;

const MINIMUM_VEHICLE_YEAR = 1950;

const MAXIMUM_SAMPLE_VINS = 10;

const catalogueCache = new Map<
    string,
    CacheEntry<VehicleCatalogue>
>();

const variantCache = new Map<
    string,
    CacheEntry<ExternalVehicleOption[]>
>();

const pendingRequests = new Map<
    string,
    Promise<unknown>
>();

/**
 * Normalize vehicle names for comparison.
 */
function normalizeName(value: string): string {
    return value
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

/**
 * Remove duplicates and sort vehicle options.
 */
function sortOptions(values: string[]): string[] {
    return [
        ...new Set(
            values
                .map((value) => value.trim())
                .filter(Boolean),
        ),
    ].sort((a, b) =>
        a.localeCompare(a === b ? b : b, undefined, {
            numeric: true,
        }),
    );
}

/**
 * Safely convert unknown values into objects.
 */
function asRecord(
    value: unknown,
): Record<string, unknown> {
    if (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value)
    ) {
        return value as Record<string, unknown>;
    }

    return {};
}

/**
 * Extract a useful error message.
 */
function getErrorMessage(
    payload: unknown,
    fallback: string,
): string {
    const record = asRecord(payload);
    const error = asRecord(record.error);

    if (typeof error.message === "string") {
        return error.message;
    }

    if (typeof error.error === "string") {
        return error.error;
    }

    if (typeof record.error === "string") {
        return record.error;
    }

    if (typeof record.message === "string") {
        return record.message;
    }

    return fallback;
}

/**
 * Shared Auto.dev HTTP request implementation.
 */
async function requestAutoDev<T>(
    baseUrl: string,
    path: string,
    options: {
        method?: "GET" | "POST";
        body?: unknown;
    } = {},
): Promise<T> {
    if (!env.AUTO_DEV_API_KEY) {
        throw new VehicleProviderError(
            "Auto.dev API key is not configured.",
            "auto_dev",
        );
    }

    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        env.VEHICLE_PROVIDER_TIMEOUT_MS,
    );

    try {
        const response = await fetch(
            `${baseUrl}${path}`,
            {
                method: options.method ?? "GET",

                headers: {
                    Accept: "application/json",

                    Authorization:
                        `Bearer ${env.AUTO_DEV_API_KEY}`,

                    ...(options.body !== undefined
                        ? {
                            "Content-Type": "application/json",
                        }
                        : {}),
                },

                ...(options.body !== undefined
                    ? {
                        body: JSON.stringify(options.body),
                    }
                    : {}),

                signal: controller.signal,
            },
        );

        const rawBody = await response.text();

        let payload: unknown;

        try {
            payload = rawBody
                ? JSON.parse(rawBody)
                : {};
        } catch {
            throw new VehicleProviderError(
                "Auto.dev returned an invalid JSON response.",
                "auto_dev",
                response.status,
            );
        }

        if (!response.ok) {
            throw new VehicleProviderError(
                getErrorMessage(
                    payload,
                    `Auto.dev returned HTTP ${response.status}.`,
                ),
                "auto_dev",
                response.status,
                typeof asRecord(asRecord(payload).error).code === "string"
                    ? asRecord(asRecord(payload).error).code as string
                    : undefined,
            );
        }

        return payload as T;

    } catch (error) {
        if (error instanceof VehicleProviderError) {
            throw error;
        }

        if (
            error instanceof Error &&
            error.name === "AbortError"
        ) {
            throw new VehicleProviderError(
                "Auto.dev request timed out.",
                "auto_dev",
            );
        }

        throw new VehicleProviderError(
            error instanceof Error
                ? error.message
                : "Unable to connect to Auto.dev.",
            "auto_dev",
        );

    } finally {
        clearTimeout(timeout);
    }
}

/**
 * Run a request once when multiple callers request
 * the same resource simultaneously.
 */
async function withPendingRequest<T>(
    key: string,
    callback: () => Promise<T>,
): Promise<T> {
    const existing = pendingRequests.get(key);

    if (existing) {
        return existing as Promise<T>;
    }

    const request = callback();

    pendingRequests.set(key, request);

    try {
        return await request;
    } finally {
        pendingRequests.delete(key);
    }
}

/**
 * Download and normalize the Auto.dev make/model catalogue.
 */
async function fetchVehicleCatalogue(): Promise<VehicleCatalogue> {
    const payload = await requestAutoDev<unknown>(
        AUTO_DEV_V1_BASE_URL,
        "/models",
    );

    const record = asRecord(payload);

    const catalogue: VehicleCatalogue = {};

    for (const [make, models] of Object.entries(record)) {
        if (!Array.isArray(models)) {
            continue;
        }

        const normalizedModels = sortOptions(
            models.filter(
                (model): model is string =>
                    typeof model === "string",
            ),
        );

        if (normalizedModels.length === 0) {
            continue;
        }

        catalogue[make.trim()] = normalizedModels;
    }

    if (Object.keys(catalogue).length === 0) {
        throw new VehicleProviderError(
            "Auto.dev returned an empty or invalid vehicle catalogue.",
            "auto_dev",
        );
    }

    return catalogue;
}

/**
 * Retrieve the make/model catalogue with caching.
 */
async function getVehicleCatalogue(): Promise<VehicleCatalogue> {
    const cacheKey = "auto_dev:vehicle_catalogue";

    const cached = catalogueCache.get(cacheKey);

    if (
        cached &&
        cached.expiresAt > Date.now()
    ) {
        return cached.value;
    }

    return withPendingRequest(
        cacheKey,
        async () => {
            const catalogue = await fetchVehicleCatalogue();

            catalogueCache.set(cacheKey, {
                value: catalogue,
                expiresAt:
                    Date.now() + CATALOGUE_CACHE_TTL_MS,
            });

            return catalogue;
        },
    );
}

/**
 * Extract a VIN from Auto.dev's example VIN URL.
 */
function extractVin(value: string): string | null {
    try {
        const url = new URL(value);

        const vin = url.pathname
            .split("/")
            .filter(Boolean)
            .pop();

        if (
            vin &&
            /^[A-HJ-NPR-Z0-9]{17}$/i.test(vin)
        ) {
            return vin.toUpperCase();
        }

    } catch {
        // The response may contain a raw VIN instead of a URL.
    }

    const normalized = value.trim().toUpperCase();

    return /^[A-HJ-NPR-Z0-9]{17}$/.test(normalized)
        ? normalized
        : null;
}

/**
 * Retrieve sample VINs matching the selected vehicle.
 */
async function getExampleVins(
    year: number,
    make: string,
    model: string,
): Promise<string[]> {
    const query = new URLSearchParams({
        "vehicle.year": String(year),
        "vehicle.make": make,
        "vehicle.model": model,
        limit: String(MAXIMUM_SAMPLE_VINS),
    });

    const response = await requestAutoDev<AutoDevExampleResponse>(
        AUTO_DEV_V2_BASE_URL,
        `/example?${query.toString()}`,
    );

    if (!Array.isArray(response.data)) {
        return [];
    }

    return [
        ...new Set(
            response.data
                .filter(
                    (value): value is string =>
                        typeof value === "string",
                )
                .map(extractVin)
                .filter(
                    (vin): vin is string =>
                        vin !== null,
                ),
        ),
    ];
}

/**
 * Decode multiple sample VINs in one bulk request.
 *
 * Note: Auto.dev still counts successful VIN decodes
 * against the account's monthly API quota.
 */
async function decodeExampleVins(
    vins: string[],
): Promise<AutoDevVariantResponse[]> {
    if (vins.length === 0) {
        return [];
    }

    const response = await requestAutoDev<AutoDevBulkResponse>(
        AUTO_DEV_V2_BASE_URL,
        "/vin/bulk",
        {
            method: "POST",
            body: {
                vins,
            },
        },
    );

    if (!Array.isArray(response.results)) {
        return [];
    }

    return response.results
        .filter(
            (result) =>
                result.statusCode === 200,
        )
        .map((result): AutoDevVariantResponse => ({
            ...(result.trim !== undefined
                ? { trim: result.trim }
                : {}),

            ...(result.trims !== undefined
                ? { trims: result.trims }
                : {}),
        }));
}

/**
 * Discover available variants for a vehicle.
 */
async function fetchVehicleVariants(
    year: number,
    make: string,
    model: string,
): Promise<ExternalVehicleOption[]> {
    const vins = await getExampleVins(
        year,
        make,
        model,
    );

    if (vins.length === 0) {
        return [];
    }

    const decodedVehicles = await decodeExampleVins(vins);

    const variants: string[] = [];

    for (const vehicle of decodedVehicles) {
        if (
            typeof vehicle.trim === "string" &&
            vehicle.trim.trim()
        ) {
            variants.push(vehicle.trim);
        }

        if (Array.isArray(vehicle.trims)) {
            variants.push(
                ...vehicle.trims.filter(
                    (trim): trim is string =>
                        typeof trim === "string",
                ),
            );
        }
    }

    return sortOptions(variants).map((value) => ({
        value,
        label: value,
        source: "auto_dev",
    }));
}

/**
 * Retrieve variants with caching and duplicate-request protection.
 */
async function getVehicleVariants(
    year: number,
    make: string,
    model: string,
): Promise<ExternalVehicleOption[]> {
    const cacheKey = [
        "auto_dev:variants",
        year,
        normalizeName(make),
        normalizeName(model),
    ].join(":");

    const cached = variantCache.get(cacheKey);

    if (
        cached &&
        cached.expiresAt > Date.now()
    ) {
        return cached.value;
    }

    return withPendingRequest(
        cacheKey,
        async () => {
            const variants = await fetchVehicleVariants(
                year,
                make,
                model,
            );

            variantCache.set(cacheKey, {
                value: variants,

                expiresAt:
                    Date.now() + (
                        variants.length > 0
                            ? VARIANT_CACHE_TTL_MS
                            : EMPTY_VARIANT_CACHE_TTL_MS
                    ),
            });

            return variants;
        },
    );
}

/**
 * Generate available vehicle years locally.
 */
function generateVehicleYears(): string[] {
    const currentYear = new Date().getFullYear();

    const years: string[] = [];

    for (
        let year = MINIMUM_VEHICLE_YEAR;
        year <= currentYear + 1;
        year++
    ) {
        years.push(String(year));
    }

    return years.reverse();
}

/**
 * Get vehicle provider status.
 */
export function getVehicleProviderStatus() {
    return {
        auto_dev: {
            configured: Boolean(env.AUTO_DEV_API_KEY),

            capabilities: [
                "makes",
                "models",
                "variants",
                "trims",
                "vin-decoding",
                "vehicle-specifications",
            ],

            cacheDurationHours: {
                catalogue: 12,
                variants: 168,
                emptyVariants: 1,
            },
        },

        karmass: {
            configured: true,

            capabilities: [
                "years",
            ],
        },

        manual: {
            configured: true,

            capabilities: [
                "variants",
                "trims",
                "vehicle-specifications",
            ],
        },
    };
}

/**
 * STEP 1:
 * Get available vehicle years.
 */
export async function getExternalVehicleYears(): Promise<
    ExternalVehicleOption[]
> {
    return generateVehicleYears().map((value) => ({
        value,
        label: value,
        source: "karmass",
    }));
}

/**
 * STEP 2:
 * Get available vehicle makes.
 */
export async function getExternalMakes(
    _year: number,
): Promise<ExternalVehicleOption[]> {
    const catalogue = await getVehicleCatalogue();

    return sortOptions(
        Object.keys(catalogue),
    ).map((value) => ({
        value,
        label: value,
        source: "auto_dev",
    }));
}

/**
 * STEP 3:
 * Get available models for a selected make.
 */
export async function getExternalModels(
    _year: number,
    make: string,
): Promise<ExternalVehicleOption[]> {
    const normalizedMake = normalizeName(make);

    if (!normalizedMake) {
        return [];
    }

    const catalogue = await getVehicleCatalogue();

    const matchingMake = Object.keys(catalogue).find(
        (catalogueMake) =>
            normalizeName(catalogueMake) === normalizedMake,
    );

    if (!matchingMake) {
        return [];
    }

    const models = catalogue[matchingMake];

    if (!models) {
        return [];
    }

    return models.map((value) => ({
        value,
        label: value,
        source: "auto_dev",
    }));
}

/**
 * STEP 4:
 * Get available variants/trims for a selected vehicle.
 */
export async function getExternalVehicleOptions(
    dimension: "variants" | "trims",
    filters: {
        year: number;
        make: string;
        model: string;
    },
): Promise<ExternalVehicleOption[]> {
    if (
        !Number.isInteger(filters.year) ||
        filters.year < MINIMUM_VEHICLE_YEAR ||
        !filters.make.trim() ||
        !filters.model.trim()
    ) {
        return [];
    }

    if (
        dimension !== "variants" &&
        dimension !== "trims"
    ) {
        return [];
    }

    return getVehicleVariants(
        filters.year,
        filters.make.trim(),
        filters.model.trim(),
    );
}