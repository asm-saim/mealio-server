import { ObjectId } from "mongodb";
import { closeDB, collections, connectDB } from "../config/db.js";
import { slugify } from "../utils/slugify.js";
import { CATEGORIES, PACKAGES } from "./seedData.js";

async function findBrokenImages(urls: string[]) {
  const broken: string[] = [];
  await Promise.all(
    [...new Set(urls)].map(async (url) => {
      try {
        const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(8000) });
        if (!res.ok) broken.push(`${res.status}  ${url}`);
      } catch {
        broken.push(`unreachable  ${url}`);
      }
    })
  );
  return broken;
}

async function run() {
  await connectDB();

  const managers = await collections
    .users()
    .find({ role: "manager", isActive: { $ne: false } })
    .sort({ createdAt: 1 })
    .toArray();
  if (managers.length === 0) {
    throw new Error('No manager accounts found. Run "npm run seed:managers" in mealio-client first.');
  }

  console.log("Checking images...");
  const broken = await findBrokenImages([
    ...CATEGORIES.map((c) => c.image),
    ...PACKAGES.flatMap((p) => [p.image, ...p.gallery]),
  ]);

  // Categories (idempotent: matched by slug, so re-running updates instead of duplicating)
  const base = Date.now();
  const categoryIds = new Map<string, ObjectId>();

  for (const [i, c] of CATEGORIES.entries()) {
    const slug = slugify(c.name);
    const doc = await collections.categories().findOneAndUpdate(
      { slug },
      {
        $set: { name: c.name, description: c.description, image: c.image, updatedAt: new Date() },
        $setOnInsert: { createdAt: new Date(base + i * 1000) },
      },
      { upsert: true, returnDocument: "after" }
    );
    if (!doc?._id) throw new Error(`Could not save category ${c.name}`);
    categoryIds.set(slug, doc._id);
  }

  // Packages (idempotent: matched by name among non-deleted packages)
  for (const [i, p] of PACKAGES.entries()) {
    const categoryId = categoryIds.get(p.category);
    if (!categoryId) throw new Error(`Unknown category slug "${p.category}" for ${p.name}`);
    const manager = managers[p.managerIndex % managers.length];
    const now = new Date();

    await collections.packages().updateOne(
      { name: p.name, isDeleted: false },
      {
        $set: {
          description: p.description,
          categoryId,
          image: p.image,
          gallery: p.gallery,
          pricePerPerson: p.pricePerPerson,
          minGuests: p.minGuests,
          menuItems: p.menu.map(([name, category, description]) => ({
            _id: new ObjectId(),
            name,
            category,
            description,
          })),
          additionalInfo: p.additionalInfo,
          managerId: String(manager._id),
          visibility: "published" as const,
          isFeatured: Boolean(p.featured),
          updatedAt: now,
        },
        // first package in the list is the newest
        $setOnInsert: { createdAt: new Date(base - i * 60_000) },
      },
      { upsert: true }
    );
  }


  // Placeholder testimonials, flagged isDemo so they are easy to find and remove later
  const DEMO_REVIEWS = [
    {
      pkg: "Royal Wedding Feast",
      name: "Farhana Akter",
      rating: 5,
      comment:
        "The biryani was the talk of the evening and the team set up and served without any fuss. Booking through Mealio was far easier than calling around.",
    },
    {
      pkg: "Executive Working Lunch",
      name: "Tanvir Hasan",
      rating: 5,
      comment:
        "Lunch boxes arrived on time and neatly packed for our whole training session. Fixed pricing meant no surprises on the bill.",
    },
    {
      pkg: "BBQ Garden Party",
      name: "Mehjabin Rahman",
      rating: 4,
      comment:
        "The live grill was a hit with our guests. Clear menu, clear price, and I only paid once everything was done.",
    },
  ];

  for (const [i, r] of DEMO_REVIEWS.entries()) {
    const pkg = await collections
      .packages()
      .findOne({ name: r.pkg, isDeleted: false }, { projection: { _id: 1 } });
    if (!pkg?._id) continue;

    await collections.reviews().updateOne(
      { isDemo: true, customerName: r.name, packageId: pkg._id },
      {
        $set: { rating: r.rating, comment: r.comment, customerId: "demo" },
        $setOnInsert: { bookingId: new ObjectId(), createdAt: new Date(base - i * 3_600_000) },
      },
      { upsert: true }
    );
  }


  const [categoryCount, packageCount] = await Promise.all([
    collections.categories().countDocuments(),
    collections.packages().countDocuments({ isDeleted: false }),
  ]);
  console.log(`Done: ${categoryCount} categories, ${packageCount} packages, ${managers.length} managers used.`);

  if (broken.length) {
    console.warn(`\n${broken.length} image URL(s) did not load. Replace them in src/scripts/seedData.ts and run the seed again:`);
    broken.forEach((b) => console.warn("  " + b));
  } else {
    console.log("All images loaded fine.");
  }
}

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDB);