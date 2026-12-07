import type { Locale } from '@finnit/core/i18n/locales';

/**
 * Finnit's privacy notice (aviso de privacidad integral, LFPDPPP), shown at
 * /privacy and linked from the apps and App Store Connect. It is a legal
 * document, not UI copy, so it lives here in both languages instead of the
 * shared messages (which the mobile app bundles). Spanish is the version
 * that governs.
 *
 * Keep it true to what the code does: when a provider, a kind of data or a
 * retention period changes, update this file and `PRIVACY_UPDATED_AT`.
 */

export const PRIVACY_CONTACT_EMAIL = 'privacy@karlhub.io';
export const PRIVACY_UPDATED_AT = '2026-12-07';

export interface PolicySection {
  id: string;
  title: string;
  /** Paragraphs; a paragraph that is a list is an array of items. */
  body: (string | string[])[];
}

export interface PrivacyPolicy {
  title: string;
  description: string;
  updated: string;
  intro: string;
  sections: PolicySection[];
}

const es: PrivacyPolicy = {
  title: 'Aviso de privacidad',
  description:
    'Qué datos personales trata Finnit, para qué, con quién los comparte y cómo ejercer tus derechos.',
  updated: 'Última actualización: 7 de diciembre de 2026',
  intro:
    'Finnit es un asistente de finanzas personales. Este aviso explica qué datos personales tratamos cuando usas la app para iOS y Android y el sitio web de Finnit, para qué los usamos y cómo puedes ejercer tus derechos, conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares y su Reglamento.',
  sections: [
    {
      id: 'controller',
      title: '1. Responsable',
      body: [
        `Carlos Daniel Pérez Gutiérrez, persona física con domicilio en Jalisco, México, es el responsable del tratamiento de tus datos personales. Para cualquier asunto de privacidad escribe a ${PRIVACY_CONTACT_EMAIL}.`,
      ],
    },
    {
      id: 'data',
      title: '2. Datos que tratamos',
      body: [
        'El acceso a Finnit es por invitación: un administrador crea tu cuenta. Tratamos:',
        [
          'Identificación y contacto: nombre, correo electrónico, idioma preferido y foto de perfil (la que subas o la de tu cuenta de Google).',
          'Inicio de sesión: contraseña (guardada solo como hash), y el identificador de tu cuenta de Google o de Apple si entras con ellas. Con Apple puedes ocultar tu correo; no lo necesitamos.',
          'Datos financieros y patrimoniales que registras o importas: cuentas y tarjetas, saldos, movimientos, categorías, presupuestos, metas, deudas y préstamos, pagos recurrentes, contactos a quienes debes o te deben (solo su nombre) y notas.',
          'Archivos que subes: estados de cuenta en PDF, fotos de tickets, capturas de pantalla de tu app bancaria y adjuntos de movimientos.',
          'Conversaciones con el asesor (si lo activas y aceptas su aviso): tus preguntas, tus respuestas a sus opciones y lo que te contesta.',
          'Conexión bancaria (si la activas): los datos de tus cuentas y movimientos que tu banco entrega a través de nuestro agregador. Tus credenciales bancarias las capturas directamente con el agregador; Finnit no las recibe ni las guarda.',
          'Lista de espera: si te apuntas en el sitio web sin tener cuenta, solo tu correo, tu idioma y de qué campaña llegaste, para avisarte cuando haya lugar.',
          'Soporte: el nombre, el correo, el tema y el mensaje que nos envías desde finnit.app/support o desde la app, para responderte. Si el correo es el de una cuenta de Finnit, la solicitud queda ligada a esa cuenta.',
          'Datos técnicos mínimos para operar el servicio: dirección IP (para limitar intentos de acceso), fecha del último inicio de sesión y, en el sitio web, estadísticas anónimas de visitas sin cookies de rastreo.',
        ],
        'Los datos financieros y patrimoniales requieren tu consentimiento expreso, que otorgas al aceptar la invitación y registrar o importar esa información. No tratamos datos personales sensibles ni datos de menores de edad: Finnit es solo para mayores de 18 años.',
      ],
    },
    {
      id: 'purposes',
      title: '3. Para qué los usamos',
      body: [
        'Finalidades necesarias para el servicio:',
        [
          'Crear y administrar tu cuenta y permitirte iniciar sesión.',
          'Registrar, importar, clasificar y mostrar tus finanzas: saldos, historial, reportes, proyecciones, recordatorios de pagos y de tarjetas.',
          'Leer tus tickets, estados de cuenta y capturas para proponerte movimientos, y sugerir categorías y nombres.',
          'Sincronizar tus datos entre tus dispositivos, también sin conexión.',
          'Si activas el asesor y aceptas su aviso, responder tus preguntas sobre tus finanzas y sobre Finnit. Las cifras las calcula Finnit con tus datos; la inteligencia artificial solo las explica, y ningún cambio se aplica sin que lo confirmes.',
          'Mantener la seguridad del servicio y atender tus solicitudes, incluidas las que nos envías desde la página de soporte (te respondemos al correo que nos dejas).',
        ],
        'No usamos tus datos para publicidad, no los vendemos y no creamos perfiles para terceros. No tenemos finalidades secundarias.',
      ],
    },
    {
      id: 'sharing',
      title: '4. Con quién se comparten',
      body: [
        'Usamos proveedores que tratan datos por cuenta nuestra, solo para prestar el servicio y bajo sus propias obligaciones de confidencialidad y seguridad. Algunos están fuera de México:',
        [
          'Infraestructura: Hetzner Online (servidores y base de datos), Amazon Web Services (almacenamiento privado y cifrado de archivos) y Vercel (sitio web).',
          'Conexión bancaria: Syncfy, agregador que se conecta con tu banco cuando tú lo autorizas.',
          'Inteligencia artificial: Anthropic, OpenAI y Google (Gemini), para leer tickets, estados de cuenta y capturas y para sugerir categorías y nombres. Les enviamos solo el texto o la imagen necesaria para cada tarea. Si activas el asesor y aceptas su aviso, también enviamos al proveedor que Finnit tenga configurado tus preguntas y las cifras y nombres necesarios para responderlas: montos, fechas y saldos, nombres de comercios, de pagos recurrentes y de categorías, y tus deudas y tarjetas (saldos, tasas y plazos). Nunca enviamos los nombres de tus contactos o de quien te prestó, números de cuenta o de tarjeta, correos ni tus notas; tus movimientos privados se envían solo sumados, sin nombre, mientras tu PIN de privacidad esté bloqueado.',
          'Traducción: Google Cloud Translation, para traducir los nombres de las categorías que creas.',
          'Inicio de sesión: Google y Apple, si eliges entrar con ellos.',
        ],
        'Estas remisiones a encargados no requieren tu consentimiento. Fuera de ellas, solo compartiríamos datos si una autoridad competente lo exige conforme a la ley.',
      ],
    },
    {
      id: 'security',
      title: '5. Seguridad y conservación',
      body: [
        'La información viaja cifrada (HTTPS), los archivos se guardan en un almacenamiento privado y cifrado al que solo accede la API tras comprobar que son tuyos, y la copia sin conexión en tu teléfono está cifrada. Puedes proteger nombres y movimientos privados con un PIN de privacidad.',
        'Conservamos tus datos mientras tu cuenta exista. Si la eliminas, los borramos como se describe en la sección siguiente. Algunos registros técnicos de sincronización se borran automáticamente a los 90 días.',
        'Las conversaciones con el asesor se guardan en tu cuenta hasta que borres una o todas (desde el asesor) y se borran con tu cuenta. El registro técnico de cuánto texto procesó la inteligencia artificial en cada respuesta, sin su contenido, se conserva hasta que elimines tu cuenta.',
      ],
    },
    {
      id: 'delete',
      title: '6. Eliminar tu cuenta',
      body: [
        'Puedes eliminar tu cuenta desde la app: Ajustes → Cuenta → Eliminar mi cuenta. Al hacerlo, se cierran todas tus sesiones y se detiene la sincronización con tu banco. Durante 30 días puedes arrepentirte iniciando sesión de nuevo; pasado ese plazo borramos de forma definitiva tu cuenta, todos tus datos financieros, tus archivos, tus solicitudes de soporte (también las enviadas con el correo de tu cuenta) y tu usuario en el agregador bancario (con tus conexiones).',
        `También puedes pedir la eliminación escribiendo a ${PRIVACY_CONTACT_EMAIL} desde el correo de tu cuenta.`,
      ],
    },
    {
      id: 'rights',
      title: '7. Tus derechos (ARCO) y tu consentimiento',
      body: [
        `Tienes derecho a acceder a tus datos, rectificarlos, cancelarlos u oponerte a su tratamiento, así como a revocar tu consentimiento o limitar el uso de tus datos. Envía tu solicitud a ${PRIVACY_CONTACT_EMAIL} con:`,
        [
          'Tu nombre y el correo de tu cuenta.',
          'El derecho que quieres ejercer y una descripción clara de los datos.',
          'Cualquier documento que ayude a localizarlos.',
        ],
        'Te responderemos en un máximo de 20 días hábiles y, si procede, aplicaremos tu solicitud dentro de los 15 días hábiles siguientes. Revocar tu consentimiento para tratar datos necesarios para el servicio implica eliminar tu cuenta. Si consideras que tu derecho no fue atendido, puedes acudir a la autoridad de protección de datos competente.',
      ],
    },
    {
      id: 'cookies',
      title: '8. Cookies',
      body: [
        'El sitio web usa cookies propias e indispensables para mantener tu sesión, tu idioma y tu tema. Las estadísticas de visitas no usan cookies ni identifican a las personas. No usamos cookies de publicidad.',
      ],
    },
    {
      id: 'changes',
      title: '9. Cambios a este aviso',
      body: [
        'Publicaremos cualquier cambio en esta página con su fecha de actualización y, si es relevante, te avisaremos en la app.',
      ],
    },
  ],
};

const en: PrivacyPolicy = {
  title: 'Privacy notice',
  description:
    'What personal data Finnit processes, why, who it is shared with and how to exercise your rights.',
  updated: 'Last updated: December 7, 2026',
  intro:
    "Finnit is a personal finance assistant. This notice explains what personal data we process when you use the iOS and Android app and Finnit's website, what we use it for and how to exercise your rights, under Mexico's Federal Law on the Protection of Personal Data Held by Private Parties. The Spanish version governs.",
  sections: [
    {
      id: 'controller',
      title: '1. Data controller',
      body: [
        `Carlos Daniel Pérez Gutiérrez, an individual based in Jalisco, Mexico, is responsible for processing your personal data. For any privacy matter, write to ${PRIVACY_CONTACT_EMAIL}.`,
      ],
    },
    {
      id: 'data',
      title: '2. Data we process',
      body: [
        'Access to Finnit is by invitation: an administrator creates your account. We process:',
        [
          'Identity and contact: name, email address, preferred language and profile photo (one you upload or your Google account picture).',
          'Sign-in: password (stored only as a hash), and your Google or Apple account identifier if you sign in with them. Apple lets you hide your email; we do not need it.',
          'Financial and asset data you record or import: accounts and cards, balances, transactions, categories, budgets, goals, debts and loans, recurring payments, contacts you owe or who owe you (name only) and notes.',
          'Files you upload: PDF statements, receipt photos, screenshots of your banking app and transaction attachments.',
          'Conversations with the advisor (if you turn it on and accept its notice): your questions, your answers to its options and what it replies.',
          'Bank connection (if you turn it on): the account and transaction data your bank provides through our aggregator. You enter your bank credentials directly with the aggregator; Finnit never receives or stores them.',
          'Waitlist: if you sign up on the website without an account, only your email, your language and which campaign brought you, to let you know when there is room.',
          'Support: the name, email, topic and message you send us from finnit.app/support or the app, to answer you. If the email belongs to a Finnit account, the request is linked to that account.',
          'Minimal technical data to run the service: IP address (to limit sign-in attempts), last sign-in date and, on the website, anonymous visit statistics without tracking cookies.',
        ],
        'Financial and asset data require your express consent, which you give by accepting the invitation and recording or importing that information. We do not process sensitive personal data or data of minors: Finnit is only for people 18 and older.',
      ],
    },
    {
      id: 'purposes',
      title: '3. What we use it for',
      body: [
        'Purposes needed to provide the service:',
        [
          'Creating and managing your account and letting you sign in.',
          'Recording, importing, categorizing and showing your finances: balances, history, reports, projections, payment and card reminders.',
          'Reading your receipts, statements and screenshots to suggest transactions, and suggesting categories and names.',
          'Syncing your data across your devices, also offline.',
          'If you turn on the advisor and accept its notice, answering your questions about your finances and about Finnit. Finnit computes the figures from your data; artificial intelligence only explains them, and no change is applied unless you confirm it.',
          'Keeping the service secure and answering your requests, including those you send from the support page (we reply to the email you leave).',
        ],
        'We do not use your data for advertising, we do not sell it and we do not build profiles for third parties. There are no secondary purposes.',
      ],
    },
    {
      id: 'sharing',
      title: '4. Who it is shared with',
      body: [
        'We use providers that process data on our behalf, only to provide the service and under their own confidentiality and security obligations. Some are outside Mexico:',
        [
          'Infrastructure: Hetzner Online (servers and database), Amazon Web Services (private, encrypted file storage) and Vercel (website).',
          'Bank connection: Syncfy, an aggregator that connects to your bank when you authorize it.',
          'Artificial intelligence: Anthropic, OpenAI and Google (Gemini), to read receipts, statements and screenshots and to suggest categories and names. We send only the text or image each task needs. If you turn on the advisor and accept its notice, we also send the provider Finnit has configured your questions and the figures and names needed to answer them: amounts, dates and balances, merchant, recurring payment and category names, and your debts and cards (balances, rates and terms). We never send the names of your contacts or of whoever lent you money, account or card numbers, emails or your notes; your private transactions are sent only as a total, without names, while your privacy PIN is locked.',
          'Translation: Google Cloud Translation, to translate the names of categories you create.',
          'Sign-in: Google and Apple, if you choose to sign in with them.',
        ],
        'These transfers to processors do not require your consent. Beyond them, we would only share data if a competent authority requires it by law.',
      ],
    },
    {
      id: 'security',
      title: '5. Security and retention',
      body: [
        'Data travels encrypted (HTTPS), files are kept in private, encrypted storage that only the API reads after checking they are yours, and the offline copy on your phone is encrypted. You can protect private names and transactions with a privacy PIN.',
        'We keep your data while your account exists. If you delete it, we erase it as described in the next section. Some technical sync records are deleted automatically after 90 days.',
        'Conversations with the advisor are kept in your account until you delete one or all of them (from the advisor) and are erased with your account. The technical record of how much text the artificial intelligence processed for each answer, without its content, is kept until you delete your account.',
      ],
    },
    {
      id: 'delete',
      title: '6. Deleting your account',
      body: [
        'You can delete your account in the app: Settings → Account → Delete my account. Every session ends and bank syncing stops. For 30 days you can change your mind by signing in again; after that we permanently erase your account, all your financial data, your files, your support requests (also those sent with your account’s email) and your user at the bank aggregator (with your connections).',
        `You can also request deletion by writing to ${PRIVACY_CONTACT_EMAIL} from your account's email address.`,
      ],
    },
    {
      id: 'rights',
      title: '7. Your rights (ARCO) and consent',
      body: [
        `You have the right to access, rectify, cancel or object to the processing of your data, and to revoke your consent or limit the use of your data. Send your request to ${PRIVACY_CONTACT_EMAIL} with:`,
        [
          "Your name and your account's email address.",
          'The right you want to exercise and a clear description of the data.',
          'Any document that helps locate it.',
        ],
        'We will answer within 20 business days and, if it applies, carry out your request within the following 15 business days. Revoking consent for data the service needs means deleting your account. If you believe your request was not handled properly, you may go to the competent data protection authority.',
      ],
    },
    {
      id: 'cookies',
      title: '8. Cookies',
      body: [
        'The website uses its own essential cookies to keep your session, language and theme. Visit statistics use no cookies and do not identify people. We use no advertising cookies.',
      ],
    },
    {
      id: 'changes',
      title: '9. Changes to this notice',
      body: [
        'We will publish any change on this page with its update date and, when relevant, let you know in the app.',
      ],
    },
  ],
};

export function privacyPolicy(locale: Locale): PrivacyPolicy {
  return locale === 'en' ? en : es;
}
