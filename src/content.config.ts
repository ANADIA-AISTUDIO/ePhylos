import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const articulos = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/articulos" }),
  schema: z.object({
    numero: z.number().int().positive(),
    titulo: z.string(),
    autores: z.tuple([z.string(), z.string()]),
    firma: z.string().default(""),
    imagen: z.string(),
    pie_imagen: z.string().default(""),
    mes: z.number().int().nonnegative().optional(),
    resumen: z.string(),
  }),
});

export const collections = { articulos };
