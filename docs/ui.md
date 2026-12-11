# Interfaz de Vaso Güira

La interfaz usa español rioplatense, con voseo y términos consistentes. Usá **Diseñar mi vaso**, **Preparar diseño**, **Confirmar diseño**, **Guardar cambios** y los nombres de estado definidos en `src/lib/order-status.ts`. Los textos indican qué puede hacer la persona o qué ocurrió. Para avisos, explicá el efecto y la acción disponible.

## Estilos y componentes existentes

| Área | Archivos | Convención |
| --- | --- | --- |
| Portada, editor y diálogos compartidos | `src/app/globals.css`, `src/app/brand.css` | Reutilizar tipografía, escala, espacios, bordes y botones de la aplicación. Mantener el encabezado fijo de la portada. |
| Acceso y panel | `src/app/admin/login.css`, `dashboard.css` | Usar la familia `orders-*`. Mantener filtros y paginación visibles, scroll del listado a ancho completo y modal de detalle con scroll propio. La cabecera y el pie quedan a la vista. Las acciones de guardado y borrado van en una fila compacta alineada a la derecha. |
| Iconos | `src/components/designer/piece-icon.tsx` | Icono coherente con la acción, espacio consistente y alineación junto al texto. Los botones de solo icono requieren nombre accesible. |
| Contacto y nombres | `phone-country-picker.tsx`, `order-fields.tsx` | Reutilizar controles del editor y del panel. El buscador de países se abre por encima del contenido sin desplazar los campos siguientes. |
| Privacidad y correo | `src/app/privacidad/`, `src/lib/order-notification-content.ts` | Mantener jerarquía y lectura móvil. Conservar estilos inline en el HTML del correo y una variante en texto plano. |

## Prioridad, estados y avisos

El pie de la portada agrupa la marca e Instagram en una primera franja. Una línea separa el copyright, la política de privacidad y el crédito de GEC. En pantallas angostas, Instagram ocupa todo el ancho útil y el crédito reserva espacio lateral para WhatsApp. Instagram y GEC abren en otra pestaña.

El acceso de consultas por WhatsApp aparece solo en la portada, fijo abajo a la derecha. El enlace abre el chat del equipo en otra pestaña y el pie reserva espacio para que sus enlaces sigan accesibles.

- Reservá la acción primaria para el paso principal. Diferenciá el borrado con el color de peligro y una confirmación. Alineá texto e icono como un conjunto. En el detalle, el orden de las acciones se documenta en [AD](specs/admin-production.md).
- Conservá los colores e iconos de estado. **Solicitado** usa azul y bandeja, **En producción** violeta y herramienta, **Completado** verde y marca de confirmación, y **En revisión** ámbar y lupa.
- Mostrá el estado de espera en la acción o región correspondiente. Durante operaciones que guardan, generan o eliminan, prevení acciones duplicadas. Los resultados de administración usan alertas flotantes abajo a la izquierda con icono y color. Los avisos de contexto, como una consecuencia antes de confirmar, quedan junto a la decisión.
- En diálogos, mantené el nombre accesible, foco, navegación con teclado y retorno de foco. Bloqueá el cierre por fuera y Escape durante la reconstrucción. Las acciones destructivas necesitan una confirmación explícita; la cancelación conserva los datos.

## Responsive y edición

- Respetá el orden visual, el ancho de los campos y la jerarquía entre título, sección y etiqueta. En pantallas angostas, apilá acciones cuando el texto no entra y asegurá que el guardado sea alcanzable dentro del área desplazable.
- En escritorio, **Eliminar seleccionados** queda a la izquierda del buscador y **Limpiar filtros** y **Buscar** a la derecha. En móvil, eliminá y limpiá en la misma línea si entran, con **Buscar** en la siguiente. Si los textos no entran, apilá las tres acciones a ancho completo.
- Mantené el lienzo interactivo en celular con teclado abierto y las herramientas accesibles. Verificá controles laterales, centro de rotación, listas de detalles, reflujo y capas. Conservá el tamaño y proporción de la plantilla en el detalle.
- En el tour, usá textos breves y acciones de navegación claras. Conservá **Omitir tour** y los pasos específicos del modo de edición.

Verificá la interfaz con [los escenarios correspondientes](verification.md#matriz-de-regresión). Si se modifica un componente compartido, probalo desde sus distintas entradas.
