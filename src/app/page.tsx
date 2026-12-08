import Image from "next/image";
import Link from "next/link";
import { DesignStart } from "@/components/design-start";
import { DesignLookup } from "@/components/design-lookup";
import { privacyPolicyHref } from "@/lib/privacy-policy";
import cupFront from "../../public/vaso-frente.png";
import cupBack from "../../public/vaso-dorso.png";
import gecLogo from "../../public/logo-gec.png";

const whatsappMessage = "¡Hola! Quiero más información sobre los vasos de egresados. ¡Gracias!";

const steps = [
  ["01", "Armá", "Elegí colores, escribí la promo y cargá los nombres."],
  ["02", "Mirá", "Revisá el diseño sobre el vaso en tiempo real."],
  ["03", "Prepará tu diseño", "Completá los datos de contacto para dejar lista la propuesta de tu curso."],
] as const;

export default function Home() {
  return (
    <div className="site-shell">
      <header className="site-header">
        <Link href="/" className="brand" aria-label="Vaso Güira, inicio">
          <Image src="/logo-vasoguira.png" alt="Vaso Güira" width={172} height={70} priority />
        </Link>
        <nav aria-label="Navegación principal">
          <DesignStart className="nav-cta" label="Diseñar mi vaso" />
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">Egresados · Córdoba</p>
            <h1>El vaso de<br /><span>tu curso.</span></h1>
            <p className="hero-lead">Combiná los colores de la promo, sumá los nombres y girá el vaso para ver cómo queda.</p>
            <div className="hero-actions">
              <DesignStart className="button button-primary" label="Diseñar mi vaso" primary />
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

        <section className="design-lookup" aria-labelledby="design-lookup-title">
          <div>
            <h2 id="design-lookup-title">¿Ya tenés un diseño?</h2>
            <p>Buscalo con el código que recibiste al confirmarlo.</p>
          </div>
          <DesignLookup />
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
      </main>
      <footer className="site-footer">
        <div className="site-footer-main">
          <div className="site-footer-brand">
            <Image src="/logo-vasoguira.png" alt="Vaso Güira" width={120} height={49} />
            <span>Diseños que hacen ruido.</span>
          </div>
          <a className="site-footer-instagram" href="https://www.instagram.com/vasoguiraegresados/"
            target="_blank" rel="noopener noreferrer" aria-label="@vasoguiraegresados en Instagram (se abre en otra pestaña)">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="3" y="3" width="18" height="18" rx="5" />
              <circle cx="12" cy="12" r="4" />
              <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
            </svg>
            <span>@vasoguiraegresados</span>
            <svg className="site-footer-external" aria-hidden="true" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 15 15 5M6 5h9v9" />
            </svg>
          </a>
        </div>
        <div className="site-footer-bottom">
          <div className="site-footer-legal">
            <small>© 2026 Vaso Güira</small>
            <Link href={privacyPolicyHref} className="site-footer-privacy">Política de privacidad</Link>
          </div>
          <a className="site-footer-credit" href="https://gecdigital.dev/" target="_blank" rel="noopener noreferrer"
            aria-label="Creado por GEC Soluciones Digitales (se abre en otra pestaña)">
            <Image src={gecLogo} alt="" sizes="24px" />
            <span>Creado por <strong>GEC Soluciones Digitales</strong></span>
          </a>
        </div>
      </footer>
      <a className="home-whatsapp" href={`https://wa.me/5493513736621?text=${encodeURIComponent(whatsappMessage)}`} target="_blank" rel="noopener noreferrer"
        aria-label="Consultas por WhatsApp (se abre en otra pestaña)" title="Consultas por WhatsApp">
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 16 16" fill="currentColor">
          <path d="M13.601 2.326A7.854 7.854 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.9 7.9 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93a7.9 7.9 0 0 0-2.327-5.607zM7.994 14.521a6.6 6.6 0 0 1-3.356-.919l-.24-.144-2.494.654.665-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.502c0-3.624 2.958-6.586 6.592-6.586a6.55 6.55 0 0 1 4.658 1.933 6.55 6.55 0 0 1 1.928 4.658c-.004 3.638-2.962 6.59-6.59 6.59m3.615-4.932c-.198-.1-1.17-.578-1.353-.646-.182-.065-.315-.1-.445.1-.133.197-.513.646-.627.775-.114.133-.232.149-.43.05-.198-.1-.836-.308-1.592-.985-.59-.525-.985-1.175-1.103-1.373-.114-.198-.011-.305.088-.404.09-.088.198-.232.297-.346.1-.114.133-.198.198-.331.065-.134.034-.248-.015-.347-.05-.1-.445-1.076-.612-1.471-.16-.389-.323-.335-.445-.343-.114-.007-.247-.007-.38-.007a.73.73 0 0 0-.53.247c-.182.198-.691.677-.691 1.654s.71 1.916.81 2.049c.098.133 1.394 2.132 3.383 2.99.47.205.84.327 1.129.419.475.152.904.129 1.246.08.38-.058 1.171-.48 1.338-.944.164-.464.164-.86.114-.943-.049-.084-.182-.133-.38-.232" />
        </svg>
      </a>
    </div>
  );
}
