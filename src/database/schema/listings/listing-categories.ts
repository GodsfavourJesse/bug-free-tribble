import { boolean, integer, jsonb, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

export type ListingCategoryAttribute = {
    key: string;
    label: string;
    type: "text" | "number" | "select" | "boolean";
    options?: string[];
    required?: boolean;
    filterable?: boolean;
};

export const listingCategories = pgTable("listing_categories", {
    id: uuid("id")
        .defaultRandom()
        .primaryKey(),

    slug: varchar(
        "slug", 
        { length: 80 }
    )
        .notNull()
        .unique(),

    name: varchar("name", { length: 120 })
        .notNull(),
    description: varchar("description", { length: 500 }),
    icon: varchar("icon", { length: 60 }).notNull().default("Package"),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    attributes: jsonb("attributes").$type<ListingCategoryAttribute[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
