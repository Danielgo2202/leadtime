const TERMS: { term: string; def: string }[] = [
  {
    term: "MW (megavatio) de carga IT",
    def: "Cuánta electricidad consumen los servidores. 1 MW alcanza para unos 800 hogares. El edificio completo usa alrededor de un 30% más por el enfriamiento.",
  },
  {
    term: "Lead time (tiempo de entrega)",
    def: "Lo que tarda un equipo desde que haces el pedido hasta que llega al sitio. Los equipos grandes se fabrican bajo pedido y pueden tardar más de un año.",
  },
  {
    term: "Pedir antes de",
    def: "La última fecha para hacer el pedido y que el equipo llegue y se instale antes de la fecha de arranque (energización).",
  },
  {
    term: "Energización",
    def: "El momento en que el data center recibe electricidad de la red y puede empezar a operar.",
  },
  {
    term: "Redundancia (N, N+1, 2N)",
    def: "Equipos de reserva. N = sin reserva; N+1 = uno extra por grupo; 2N = todo duplicado.",
  },
  {
    term: "BOM (lista de equipos)",
    def: "Del inglés Bill of Materials: la lista de equipos que hay que comprar, con cantidades.",
  },
  {
    term: "RFQ (solicitud de cotización)",
    def: "Un correo formal que pide a un proveedor precio y plazo de entrega. Aquí te lo damos redactado, listo para enviar.",
  },
  {
    term: "OEM",
    def: "Fabricante original del equipo (por ejemplo, la marca que lo produce en su fábrica).",
  },
];

export function Glossary() {
  return (
    <details id="glosario" className="group scroll-mt-24 rounded-xl border border-white/10 bg-zinc-900/60">
      <summary className="flex cursor-pointer select-none items-center justify-between px-6 py-4">
        <span className="text-lg font-semibold text-zinc-100">
          Glosario: ¿qué significa cada término?
          <span className="ml-2 text-[15px] font-normal text-zinc-500">MW, lead time, RFQ, redundancia…</span>
        </span>
        <span className="text-sm font-semibold text-amber-400 group-open:hidden">Mostrar</span>
        <span className="hidden text-sm font-semibold text-amber-400 group-open:inline">Ocultar</span>
      </summary>
      <dl className="grid gap-x-8 md:grid-cols-2 gap-y-4 border-t border-white/10 px-6 py-5">
        {TERMS.map((t) => (
          <div key={t.term}>
            <dt className="text-[15px] font-semibold text-amber-200">{t.term}</dt>
            <dd className="mt-0.5 text-[15px] leading-relaxed text-zinc-300">{t.def}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
