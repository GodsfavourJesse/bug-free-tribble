import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../../database/index.ts";
import { users, dealerProfiles } from "../../database/schema/index.ts";

/** Public identity for seller storefronts. Contact details are never exposed here. */
export async function getPublicSellerProfile(request: Request, response: Response): Promise<void> {
    const sellerId = request.params.sellerId;
    if (typeof sellerId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sellerId)) {
        response.status(400).json({ success: false, message: "A valid seller ID is required." });
        return;
    }

    const [seller] = await db.select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        avatarUrl: users.avatarUrl,
        accountType: users.accountType,
        createdAt: users.createdAt,
        dealerName: dealerProfiles.companyName,
        dealerVerified: dealerProfiles.verified,
    }).from(users)
        .leftJoin(dealerProfiles, eq(dealerProfiles.userId, users.id))
        .where(and(eq(users.id, sellerId), eq(users.status, "ACTIVE")))
        .limit(1);

    if (!seller || seller.accountType === "USER" && !seller.firstName) {
        response.status(404).json({ success: false, message: "Seller not found." });
        return;
    }

    response.status(200).json({
        success: true,
        data: {
            id: seller.id,
            displayName: seller.accountType === "DEALER" && seller.dealerVerified && seller.dealerName
                ? seller.dealerName
                : [seller.firstName, seller.lastName].filter(Boolean).join(" "),
            firstName: seller.firstName,
            lastName: seller.lastName,
            avatarUrl: seller.avatarUrl,
            accountType: seller.accountType,
            createdAt: seller.createdAt,
            verifiedDealer: seller.accountType === "DEALER" && seller.dealerVerified === true,
        },
    });
}
