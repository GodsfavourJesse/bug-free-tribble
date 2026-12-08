import { and, desc, eq, gt, ilike, isNull, or, sql } from "drizzle-orm";
import { db } from "../../../database/index.ts";
import { dealerProfiles, listings, users } from "../../../database/schema/index.ts";

export interface PublicDealerDirectoryQuery {
    search?: string;
    page: number;
    limit: number;
}

/** Returns active sellers who have at least one currently published listing. */
export async function getPublicDealers(query: PublicDealerDirectoryQuery) {
    const page = query.page;
    const limit = query.limit;
    const search = query.search?.trim().slice(0, 100);
    const offset = (page - 1) * limit;
    const now = new Date();

    const conditions = [
        eq(users.status, "ACTIVE"),
        eq(listings.status, "APPROVED"),
        sql`LOWER(${listings.country}) = 'nigeria'`,
        or(isNull(listings.expiresAt), gt(listings.expiresAt, now))!,
    ];

    if (search) {
        const pattern = `%${search}%`;
        conditions.push(or(
            ilike(users.firstName, pattern),
            ilike(users.lastName, pattern),
            ilike(dealerProfiles.companyName, pattern),
            ilike(dealerProfiles.bio, pattern),
        )!);
    }

    const whereCondition = and(...conditions);
    const [sellers, countResult] = await Promise.all([
        db.select({
            id: users.id,
            userId: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
            accountType: users.accountType,
            verified: sql<boolean>`COALESCE(${dealerProfiles.verified}, false)`,
            verifiedAt: dealerProfiles.verifiedAt,
            companyName: dealerProfiles.companyName,
            bio: dealerProfiles.bio,
            profilePictureUrl: sql<string | null>`COALESCE(${dealerProfiles.profilePictureUrl}, ${users.avatarUrl})`,
            coverPhotoUrl: dealerProfiles.coverPhotoUrl,
            createdAt: users.createdAt,
            listingCount: sql<number>`count(${listings.id})::int`,
        })
            .from(users)
            .innerJoin(listings, eq(listings.sellerId, users.id))
            .leftJoin(dealerProfiles, eq(dealerProfiles.userId, users.id))
            .where(whereCondition)
            .groupBy(users.id, dealerProfiles.id)
            .orderBy(desc(sql`count(${listings.id})`), desc(users.createdAt))
            .limit(limit)
            .offset(offset),
        db.select({ count: sql<number>`count(distinct ${users.id})::int` })
            .from(users)
            .innerJoin(listings, eq(listings.sellerId, users.id))
            .leftJoin(dealerProfiles, eq(dealerProfiles.userId, users.id))
            .where(whereCondition),
    ]);

    const total = countResult[0]?.count ?? 0;
    const totalPages = Math.ceil(total / limit);

    return {
        items: sellers.map((seller) => ({
            ...seller,
            displayName: seller.accountType === "DEALER" && seller.companyName
                ? seller.companyName
                : [seller.firstName, seller.lastName].filter(Boolean).join(" "),
        })),
        pagination: {
            page,
            limit,
            total,
            totalPages,
            hasNextPage: page < totalPages,
            hasPreviousPage: page > 1,
        },
    };
}
