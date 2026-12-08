CREATE TABLE "listing_categories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" varchar(80) NOT NULL UNIQUE,
  "name" varchar(120) NOT NULL,
  "description" varchar(500),
  "icon" varchar(60) DEFAULT 'Package' NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "attributes" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

INSERT INTO "listing_categories" ("slug", "name", "description", "icon", "sort_order", "attributes") VALUES
('vehicles', 'Vehicles', 'Cars, motorcycles, buses and more.', 'CarFront', 1, '[{"key":"make","label":"Make","type":"text","filterable":true},{"key":"model","label":"Model","type":"text","filterable":true},{"key":"year","label":"Year","type":"number","filterable":true},{"key":"fuelType","label":"Fuel type","type":"select","options":["Petrol","Diesel","Hybrid","Electric","Other"],"filterable":true},{"key":"transmission","label":"Transmission","type":"select","options":["Automatic","Manual","CVT","Other"],"filterable":true}]'),
('property', 'Property', 'Homes, land and commercial property.', 'House', 2, '[{"key":"propertyType","label":"Property type","type":"select","options":["Apartment","House","Land","Commercial","Other"],"filterable":true},{"key":"bedrooms","label":"Bedrooms","type":"number","filterable":true},{"key":"furnishing","label":"Furnishing","type":"select","options":["Furnished","Part-furnished","Unfurnished"],"filterable":true}]'),
('phones-tablets', 'Phones and tablets', 'Phones, tablets and accessories.', 'Smartphone', 3, '[{"key":"brand","label":"Brand","type":"text","filterable":true},{"key":"storage","label":"Storage","type":"select","options":["32 GB","64 GB","128 GB","256 GB","512 GB","1 TB"],"filterable":true},{"key":"condition","label":"Condition","type":"select","options":["Brand new","Used - like new","Used - good","Used - fair"],"filterable":true}]'),
('electronics', 'Electronics', 'Computers, TVs, audio and electronics.', 'Monitor', 4, '[{"key":"brand","label":"Brand","type":"text","filterable":true},{"key":"condition","label":"Condition","type":"select","options":["Brand new","Used - like new","Used - good","Used - fair"],"filterable":true}]'),
('home-furniture-appliances', 'Home, furniture and appliances', 'Furniture, home goods and appliances.', 'Sofa', 5, '[{"key":"productType","label":"Product type","type":"text","filterable":true},{"key":"condition","label":"Condition","type":"select","options":["Brand new","Used - like new","Used - good","Used - fair"],"filterable":true}]'),
('fashion', 'Fashion', 'Clothing, shoes, bags and accessories.', 'Shirt', 6, '[{"key":"size","label":"Size","type":"text","filterable":true},{"key":"gender","label":"For","type":"select","options":["Women","Men","Unisex","Kids"],"filterable":true}]'),
('beauty-personal-care', 'Beauty and personal care', 'Beauty, skincare and personal care products.', 'Sparkles', 7, '[{"key":"brand","label":"Brand","type":"text","filterable":true},{"key":"productType","label":"Product type","type":"text","filterable":true}]'),
('services', 'Services', 'Professional, home and business services.', 'BriefcaseBusiness', 8, '[{"key":"serviceType","label":"Service type","type":"text","filterable":true},{"key":"availability","label":"Availability","type":"text","filterable":true}]'),
('repair-construction', 'Repair and construction', 'Building materials, tools and repair services.', 'Hammer', 9, '[{"key":"serviceType","label":"Service or item type","type":"text","filterable":true}]'),
('commercial-equipment-tools', 'Commercial equipment and tools', 'Machinery, equipment and professional tools.', 'Wrench', 10, '[{"key":"equipmentType","label":"Equipment type","type":"text","filterable":true},{"key":"condition","label":"Condition","type":"select","options":["Brand new","Used - like new","Used - good","Used - fair"],"filterable":true}]'),
('leisure-activities', 'Leisure and activities', 'Sports, hobbies, travel and experiences.', 'TentTree', 11, '[{"key":"activityType","label":"Activity type","type":"text","filterable":true}]'),
('babies-kids', 'Babies and kids', 'Baby, children and maternity products.', 'Baby', 12, '[{"key":"ageRange","label":"Age range","type":"text","filterable":true},{"key":"condition","label":"Condition","type":"select","options":["Brand new","Used - like new","Used - good","Used - fair"],"filterable":true}]'),
('food', 'Food', 'Food, groceries and beverages.', 'Apple', 13, '[{"key":"foodType","label":"Food type","type":"text","filterable":true}]'),
('agriculture-farming', 'Agriculture and farming', 'Farm produce, livestock inputs and equipment.', 'Wheat', 14, '[{"key":"farmType","label":"Type","type":"text","filterable":true}]'),
('animals-pets', 'Animals and pets', 'Pets, animal care and accessories.', 'PawPrint', 15, '[{"key":"animalType","label":"Animal type","type":"text","filterable":true}]'),
('jobs', 'Jobs', 'Employment opportunities and recruitment.', 'Briefcase', 16, '[{"key":"employmentType","label":"Employment type","type":"select","options":["Full-time","Part-time","Contract","Temporary","Internship"],"filterable":true},{"key":"workMode","label":"Work mode","type":"select","options":["On-site","Hybrid","Remote"],"filterable":true}]');

ALTER TABLE "listings" ADD COLUMN "category_id" uuid;
ALTER TABLE "listings" ADD COLUMN "product_condition" varchar(40);
UPDATE "listings" SET "category_id" = (SELECT "id" FROM "listing_categories" WHERE "slug" = 'vehicles') WHERE "category_id" IS NULL;
ALTER TABLE "listings" ALTER COLUMN "category_id" SET NOT NULL;
ALTER TABLE "listings" ADD CONSTRAINT "listings_category_id_listing_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "listing_categories"("id") ON DELETE RESTRICT;
CREATE INDEX "listings_category_status_idx" ON "listings" ("category_id", "status", "created_at");
ALTER TABLE "listings" DROP CONSTRAINT IF EXISTS "listings_vehicle_identity_valid";
ALTER TABLE "listings" ADD CONSTRAINT "listings_vehicle_identity_valid" CHECK (
  ("vehicle_variant_id" IS NULL AND "make_name" IS NULL AND "model_name" IS NULL AND "year" IS NULL)
  OR "vehicle_variant_id" IS NOT NULL
  OR (NULLIF(BTRIM("make_name"), '') IS NOT NULL AND NULLIF(BTRIM("model_name"), '') IS NOT NULL AND "year" IS NOT NULL)
);
