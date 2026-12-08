import type { Request, Response } from "express";
import { asc, eq } from "drizzle-orm";
import { db } from "../../database/index.ts";
import { listingCategories } from "../../database/schema/index.ts";

export async function listMarketplaceCategories(_request: Request, response: Response): Promise<void> {
    const categories = await db.select({ 
        id: listingCategories.id, 
        slug: listingCategories.slug, 
        name: listingCategories.name, 
        description: listingCategories.description, 
        icon: listingCategories.icon, 
        sortOrder: listingCategories.sortOrder, 
        attributes: listingCategories.attributes 
    })
    .from(listingCategories).where(
        eq(
            listingCategories.active, 
            true
        )).orderBy(asc(
            listingCategories.sortOrder
        ));
    response.status(200).json({ 
        success: true, 
        data: { categories } 
    });
}