import { z } from "zod";

const VEHICLE_FEATURES = new Set([
    "360 Camera", "Airbags", "Alloy wheels", "AM/FM radio", "Android Auto",
    "Anti-lock brakes", "Armrests", "Blind spot monitor", "Bullbar", "CarPlay",
    "CD player", "Cruise control", "Electric mirrors", "Electric windows",
    "Front fog lamps", "Leather seats", "LED headlights", "Parking assist",
    "Parking sensors", "Reverse camera", "Roof rack", "Side steps", "Spotlight",
    "Sunroof", "Traction control", "Winch", "Xenon lights",
]);

const optionalTrimmedText = (max: number) =>
    z.string().trim().max(max).optional().or(z.literal(""));

const specificationsSchema = z
    .record(
        z.string().trim().min(1).max(80),
        z.union([
            z.string().trim().max(500),
            z.number().finite(),
            z.boolean(),
            z.null(),
            z.array(z.string().trim().min(1).max(120)).max(40),
        ]),
    )
    .default({});

const listingFieldsSchema = z.object({
    /**
     * Optional EMEVEND catalogue relationship.
     *
     * External and manually entered vehicles do not
     * have a EMEVEND catalogue UUID.
     */
    vehicleVariantId: z.string().uuid().nullable().optional(),

    /**
     * Independent vehicle identity snapshots.
     *
     * Required for every newly created listing.
     */
    makeName: z.string().trim().min(1).max(100).optional(),

    modelName: z.string().trim().min(1).max(120).optional(),

    year: z.coerce.number().int().min(1886).max(2100).optional(),

    /**
     * Optional vehicle generation and variant details.
     */
    generationName: optionalTrimmedText(120),

    variantName: optionalTrimmedText(160),

    bodyStyle: optionalTrimmedText(60),
    fuelType: optionalTrimmedText(60),
    transmission: optionalTrimmedText(60),
    driveType: optionalTrimmedText(60),
    engineCapacity: optionalTrimmedText(60),

    horsepower: z.coerce.number().int().nonnegative().optional(),

    exteriorColor: optionalTrimmedText(80),
    interiorColor: optionalTrimmedText(80),

    seats: z.coerce.number().int().positive().max(100).optional(),

    doors: z.coerce.number().int().positive().max(20).optional(),

    specifications: specificationsSchema,

    title: z.string().trim().min(5).max(200),

    description: z.string().trim().min(10).max(10000),

    price: z.coerce.number().finite().positive(),

    currency: z.string().trim().min(3).max(10).default("NGN"),

    mileage: z.coerce.number().int().nonnegative().optional(),

    condition: z
        .enum([
            "BRAND_NEW",
            "FOREIGN_USED",
            "NIGERIAN_USED",
        ])
        .default("NIGERIAN_USED"),

    country: z.string().trim().min(1).max(100).default("Nigeria"),

    state: z.string().trim().min(1, "State is required.").max(100),

    city: z.string().trim().min(1, "Local government area is required.").max(100),
    categorySlug: z.string().trim().min(1).max(80).default("vehicles"),
    productCondition: z.enum(["NEW", "USED_LIKE_NEW", "USED_GOOD", "USED_FAIR"]).optional(),
});

function validateCategoryFields(
    value: z.infer<typeof listingFieldsSchema>,
    ctx: z.RefinementCtx,
) {
    if (value.categorySlug === "vehicles") {
        if (!value.makeName) ctx.addIssue({ code: "custom", path: ["makeName"], message: "Vehicle make is required." });
        if (!value.modelName) ctx.addIssue({ code: "custom", path: ["modelName"], message: "Vehicle model is required." });
        if (!value.year) ctx.addIssue({ code: "custom", path: ["year"], message: "Vehicle year is required." });

        const vin = value.specifications.vinChassisNumber;
        if (vin !== undefined && (typeof vin !== "string" || vin.length > 80)) {
            ctx.addIssue({ code: "custom", path: ["specifications", "vinChassisNumber"], message: "VIN / chassis number must be 80 characters or fewer." });
        }

        const registered = value.specifications.registeredVehicle;
        if (registered !== undefined && registered !== "YES" && registered !== "NO") {
            ctx.addIssue({ code: "custom", path: ["specifications", "registeredVehicle"], message: "Choose Yes or No for vehicle registration." });
        }

        const features = value.specifications.vehicleFeatures;
        if (features !== undefined && (!Array.isArray(features) || features.some((feature) => typeof feature !== "string" || !VEHICLE_FEATURES.has(feature)))) {
            ctx.addIssue({ code: "custom", path: ["specifications", "vehicleFeatures"], message: "Vehicle features must be a list of feature names." });
        }
    } else if (!value.productCondition) {
        ctx.addIssue({ code: "custom", path: ["productCondition"], message: "Select the product condition." });
    }
}

/**
 * Every new listing must contain independent vehicle identity
 * snapshots, regardless of its catalogue source.
 */
export const createListingSchema = listingFieldsSchema.superRefine(
    validateCategoryFields,
);

/**
 * Existing listings can be updated partially.
 *
 * Omitted fields remain unchanged.
 */
export const updateListingSchema = listingFieldsSchema.partial().superRefine(
    (value, ctx) => {
        // Only validate category-specific required fields when the request
        // explicitly changes the category. Other updates remain partial.
        if (value.categorySlug === undefined) return;

        if (value.categorySlug === "vehicles") {
            if (!value.makeName) ctx.addIssue({ code: "custom", path: ["makeName"], message: "Vehicle make is required when changing to Vehicles." });
            if (!value.modelName) ctx.addIssue({ code: "custom", path: ["modelName"], message: "Vehicle model is required when changing to Vehicles." });
            if (!value.year) ctx.addIssue({ code: "custom", path: ["year"], message: "Vehicle year is required when changing to Vehicles." });
        } else if (!value.productCondition) {
            ctx.addIssue({ code: "custom", path: ["productCondition"], message: "Select the product condition when changing category." });
        }
    },
);

export const listingImageSchema = z.object({
    sortOrder: z.coerce.number().int().nonnegative().default(0),
});
