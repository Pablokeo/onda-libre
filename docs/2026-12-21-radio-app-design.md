# App de radio online (diseño corto)

**Intención:** app original para escuchar radio por internet, inspirada en las funciones de apps tipo "RADIONLINE" pero sin copiar su nombre, logo, diseño ni textos.

**Objetivos:** buscar emisoras, escuchar en directo, guardar favoritas, ver recientes, explorar por categorías (noticias, música, deportes, país/ciudad), empezando por España.
**No objetivos:** cuentas de usuario, tienda de apps, grabación, podcasts.
**Anti-objetivos:** parecerse visualmente a RADIONLINE o usar su marca.

**Enfoques considerados:**
1. App web instalable (PWA) en un solo HTML + directorio público Radio Browser — elegido: sin tienda, funciona en móvil y PC, sin servidor propio.
2. App nativa Android — descartado: requiere compilación/firma y tienda.
3. Lista fija de emisoras a mano — descartado: pocas emisoras y enlaces que caducan.

**Decidido:** pantalla con buscador, favoritas en tarjetas, categorías; barra de reproductor fija (logo, nombre, play/pausa, volumen); estrella de favorita guardada en el dispositivo (localStorage); recientes; modo oscuro; temporizador de apagado; nombre propio nuevo ("Onda Libre" como propuesta).
**Restricciones:** el audio suena en el navegador del usuario; algunas emisoras solo emiten por http o bloquean la reproducción y deben mostrarse como "no disponible".
**Para quien construye:** estilo visual, iconos, número de resultados, manejo de errores.
