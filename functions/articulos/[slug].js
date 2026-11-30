import { limitarSerie } from "../../lib/limite.js";
export const onRequest = (ctx) => limitarSerie(ctx, "slug");
