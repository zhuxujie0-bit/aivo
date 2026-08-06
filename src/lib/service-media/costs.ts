import { IMAGE_COST, aiToolCost } from "@/lib/credit-costs";
import type { ServiceMediaOperation } from "@/lib/service-media/contracts";

const SERVICE_MEDIA_OPERATION_COSTS: Record<ServiceMediaOperation, number> = {
  poster: IMAGE_COST,
  product_image: IMAGE_COST,
  scene_replace: aiToolCost("scene"),
  cutout: aiToolCost("cutout"),
  upscale: aiToolCost("upscale"),
  recolor: aiToolCost("recolor"),
  image_translate: aiToolCost("translate"),
};

export function serviceMediaOperationCost(operation: ServiceMediaOperation): number {
  return SERVICE_MEDIA_OPERATION_COSTS[operation];
}
