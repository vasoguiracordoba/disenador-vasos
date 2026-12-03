import type { Metadata } from "next";
import Link from "next/link";
import { privacyPolicyVersion } from "@/lib/privacy-policy";
import "./privacy.css";

export const metadata: Metadata = {
  title: "Política de privacidad | Vaso Güira",
  description: "Cómo Vaso Güira usa y protege los datos del diseñador de vasos y cómo ejercer tus derechos.",
};

const sections = [
  ["datos", "Qué datos usamos"],
  ["diseno", "Borradores y diseños compartidos"],
  ["fotos", "Fotos de referencia e IA"],
  ["proveedores", "Servicios y conservación"],
  ["derechos", "Tus derechos"],
] as const;

export default function PrivacyPage() {
  return (
    <main className="privacy-page">
      <header className="privacy-header">
        <div className="privacy-wrap">
          <Link className="privacy-back" href="/"><span aria-hidden="true">←</span> Volver al inicio</Link>
          <h1>Política de privacidad</h1>
          <p>Cómo Vaso Güira usa los datos que ingresás al crear, enviar y compartir tu diseño.</p>
          <time dateTime={privacyPolicyVersion}>Versión del {privacyPolicyVersion.split("-").reverse().join("/")}</time>
        </div>
      </header>
      <div className="privacy-wrap privacy-layout">
        <nav className="privacy-index" aria-label="En esta página">
          <p>En esta página</p>
          <ul>{sections.map(([id, title]) => <li key={id}><a href={`#${id}`}>{title}</a></li>)}</ul>
        </nav>
        <article className="privacy-content">
          <section id="datos">
            <h2>Qué datos usamos</h2>
            <p>Para enviar un pedido necesitamos tu nombre, tu número de WhatsApp, la cantidad de vasos y el diseño. Usamos estos datos para identificar la solicitud, gestionar el pedido, preparar los vasos y comunicarnos con vos si hace falta.</p>
            <p>La lista de nombres para personalizar los vasos es opcional. Si incluís datos de otras personas, asegurate de tener autorización para compartirlos. Al confirmar registramos la fecha y la versión de la política que aceptaste.</p>
            <p>Podés usar el diseñador sin enviar un pedido. Para confirmarlo, necesitás completar los datos obligatorios y aceptar esta política.</p>
          </section>
          <section id="diseno">
            <h2>Borradores y diseños compartidos</h2>
            <p>El navegador guarda el borrador y sus imágenes localmente para que puedas continuar en ese dispositivo. El diseñador borra el borrador al confirmar el pedido. También podés descartarlo al empezar de cero o borrar los datos del sitio desde el navegador.</p>
            <p>Quien tenga el código del diseño puede abrir la vista 3D sin iniciar sesión. Esa vista no muestra la ficha del pedido ni los datos de contacto. Si escribís nombres u otros datos en la estampa, podrán verse como parte del diseño.</p>
          </section>
          <section id="fotos">
            <h2>Fotos de referencia e IA</h2>
            <p>Si elegís reconstruir una estampa desde una foto, enviamos el recorte que seleccionaste a OpenAI para revisar el contenido y analizar o recrear el diseño. Vaso Güira no guarda la foto de referencia como parte del pedido. Si incorporás el resultado al diseño y lo confirmás, se guarda el resultado con el pedido.</p>
            <p>Elegí un recorte centrado en la estampa y evitá incluir caras o datos personales que no hagan falta. El procesamiento del recorte está sujeto a las condiciones del proveedor.</p>
          </section>
          <section id="proveedores">
            <h2>Servicios y conservación</h2>
            <p>El equipo autorizado de Vaso Güira puede consultar los pedidos. Usamos Supabase para almacenar los datos, Cloudflare R2 para los archivos del diseño y Gmail para avisar al equipo cuando se confirma un pedido. Estos servicios y OpenAI pueden procesar información fuera de Argentina.</p>
            <p>Cuando el equipo pasa un pedido a producción, guarda en una carpeta de Google Drive un PDF con la estampa de cada vaso, incluyendo el nombre a imprimir cuando corresponda. La carpeta del pedido se identifica con el nombre del solicitante y la fecha de producción. El equipo de impresión accede a estos archivos para preparar el pedido.</p>
            <p>Los datos del pedido se conservan mientras sean necesarios para su gestión y seguimiento o para cumplir obligaciones aplicables. Podés solicitar la supresión cuando corresponda.</p>
          </section>
          <section id="derechos">
            <h2>Tus derechos</h2>
            <p>Podés solicitar acceso, rectificación, actualización o supresión de tus datos según la Ley argentina 25.326. Escribí a Vaso Güira e indicá el código del diseño si lo tenés.</p>
            <p><a href="mailto:vasoguiracordoba@gmail.com">vasoguiracordoba@gmail.com</a></p>
            <p>Si necesitás consultar tus derechos o presentar un reclamo, podés acudir a la <a href="https://www.argentina.gob.ar/aaip/datospersonales/derechos">Agencia de Acceso a la Información Pública (AAIP)</a>.</p>
          </section>
        </article>
      </div>
    </main>
  );
}
