import { fal } from "@fal-ai/client";

fal.config({ credentials: "9248f069-aa04-49c5-9064-ddedd3172593:d923f8ff3a1364b070b3d3217b0644a2" });

// A clean product photo (cosmetic serum bottle on white) — publicly accessible
const PRODUCT_URL = "https://images.unsplash.com/photo-1608248597279-f99d160bfcbc?w=800&q=80";

async function run() {
  console.log("Uploading source image to fal storage...");
  const resp = await fetch(PRODUCT_URL);
  const blob = await resp.blob();
  const file = new File([blob], "product.jpg", { type: "image/jpeg" });
  const uploadedUrl = await fal.storage.upload(file);
  console.log("Source URL:", uploadedUrl);

  const results = {};

  // 1. AI 抠图
  console.log("\n[1/4] AI 抠图 (birefnet)...");
  try {
    const r = await fal.subscribe("fal-ai/birefnet", {
      input: { image_url: uploadedUrl, output_format: "png" },
    });
    results["AI 抠图"] = r.data?.image?.url;
    console.log("  ✓", results["AI 抠图"]);
  } catch (e) { console.error("  ✗", e.message); }

  // 2. 无损放大 (aura-sr)
  console.log("\n[2/4] 无损放大 (aura-sr)...");
  try {
    const r = await fal.subscribe("fal-ai/aura-sr", {
      input: { image_url: uploadedUrl, upscale_factor: 4, overlapping_tiles: true },
    });
    results["无损放大"] = r.data?.image?.url;
    console.log("  ✓", results["无损放大"]);
  } catch (e) { console.error("  ✗", e.message); }

  // 3. 场景替换 (bria background replace)
  console.log("\n[3/4] 场景替换 (bria/background/replace)...");
  try {
    const r = await fal.subscribe("fal-ai/bria/background/replace", {
      input: {
        image_url: uploadedUrl,
        prompt: "modern minimal studio, soft purple gradient background, product photography lighting",
      },
    });
    results["场景替换"] = r.data?.images?.[0]?.url;
    console.log("  ✓", results["场景替换"]);
  } catch (e) { console.error("  ✗", e.message); }

  // 4. 商品换色 (gpt-image-2/edit)
  console.log("\n[4/4] 商品换色 (gpt-image-2/edit)...");
  try {
    const r = await fal.subscribe("openai/gpt-image-2/edit", {
      input: {
        prompt: "Change the color of this product: rose gold metallic. Keep the exact same product shape, material texture, composition, and lighting. Only change the color.",
        image_urls: [uploadedUrl],
        num_images: 1,
        quality: "medium",
        output_format: "jpeg",
      },
    });
    results["商品换色"] = r.data?.images?.[0]?.url;
    console.log("  ✓", results["商品换色"]);
  } catch (e) { console.error("  ✗", e.message); }

  console.log("\n\n=== RESULTS ===");
  for (const [tool, url] of Object.entries(results)) {
    console.log(`"${tool}": "${url}",`);
  }
}

run().catch(console.error);
