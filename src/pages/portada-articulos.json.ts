import catalog from "../generated/catalog.json";
// Artículos publicados que la portada puede mostrar al azar (los cerrados no aparecen).
export function GET() {
  const lista = catalog.articulos
    .filter((a: any) => a.publicado)
    .map((a: any) => ({ slug: a.slug, titulo: a.titulo, resumen: a.resumen, imagen: a.imagen, autores: a.autores }));
  return new Response(JSON.stringify(lista), { headers: { "Content-Type": "application/json" } });
}
