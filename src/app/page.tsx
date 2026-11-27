import Image from "next/image";
import Link from "next/link";
import { DesignStart } from "@/components/design-start";
import cupFront from "../../public/vaso-frente.png";
import cupBack from "../../public/vaso-dorso.png";

const steps = [
  ["01", "Armá", "Elegí colores, escribí la promo y cargá los nombres."],
  ["02", "Mirá", "Revisá el diseño sobre el vaso en tiempo real."],
  ["03", "Prepará tu diseño", "Completá los datos de contacto para dejar lista la propuesta de tu curso."],
] as const;

export default function Home() {
  return (
    <main className="site-shell">
      <header className="site-header">
        <Link href="/" className="brand" aria-label="Vaso Güira, inicio">
          <Image src="/logo-vasoguira.png" alt="Vaso Güira" width={172} height={70} priority />
        </Link>
        <nav aria-label="Navegación principal">
          <DesignStart className="nav-cta" label="Diseñar mi vaso" />
        </nav>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Egresados · Córdoba</p>
          <h1>El vaso de<br /><span>tu curso.</span></h1>
          <p className="hero-lead">Combiná los colores de la promo, sumá los nombres y girá el vaso para ver cómo queda.</p>
          <div className="hero-actions">
            <DesignStart className="button button-primary" label="Diseñar mi vaso" />
            <a className="text-link" href="#como-funciona">Ver cómo funciona ↓</a>
          </div>
        </div>
        <figure className="product-study">
          <div className="product-pair">
            <Image src={cupFront} sizes="(max-width: 950px) 50vw, 25vw" alt="Frente del vaso de Emi, con el año de la promo" priority />
            <Image src={cupBack} sizes="(max-width: 950px) 50vw, 25vw" alt="Dorso del mismo vaso con la frase de la promoción" />
          </div>
          <figcaption><strong>Vaso Güira de egresados</strong><span>Frente y dorso</span></figcaption>
        </figure>
      </section>

      <section id="como-funciona" className="process-section">
        <div className="section-heading">
          <h2>Cómo funciona</h2>
        </div>
        <div className="step-grid">
          {steps.map(([number, title, copy]) => (
            <article className="step-card" key={number}>
              <span>{number}</span><h3>{title}</h3><p>{copy}</p>
            </article>
          ))}
        </div>
      </section>
      <footer><Image src="/logo-vasoguira.png" alt="" width={120} height={49} style={{ width: 120, height: "auto" }} /><p>Diseños que hacen ruido.</p><small>© 2026 Vaso Güira</small></footer>
    </main>
  );
}
