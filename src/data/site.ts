import amazon from "./amazon.json";

/** Etiqueta de afiliado de Amazon. Vacía: los enlaces se publican sin el parámetro tag.
 *  El valor vive en src/data/amazon.json, la única fuente. */
export const amazonAffiliateTag = amazon.tag;

/** Enlaces de redes. Sustituya "#" por la URL real cuando exista. */
export const social = {
  linkedin: "https://www.linkedin.com/company/ephylos-magazine/",
  x: "#",
  instagram: "#",
} as const;

export const siteMeta = {
  nombre: "ePhylos",
  slogan: "Contrastando ideas, construyendo opiniones.",
  edicion: "REVISTA DIGITAL INTELIGENTE",
  descripcion:
    "Revista digital de ensayos que confrontan a dos pensadores de campos distintos: A frente a B.",
};
