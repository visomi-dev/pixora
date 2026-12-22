export const locales = ['en', 'es'] as const;

export type Locale = (typeof locales)[number];

const en = {
  navigation: 'Main navigation',
  language: 'Language',
  skip: 'Skip to content',
  docs: 'Docs',
  play: 'Play',
  agentIndex: 'Documentation index for agents',
  notFound: {
    title: 'Page not found · Pixora',
    description: 'The requested Pixora page could not be found.',
    heading: 'Page not found',
    detail: 'Check the address or return to the Pixora website.',
    back: 'Back to Pixora',
  },
};

export const messages = {
  en,
  es: {
    navigation: 'Navegación principal',
    language: 'Idioma',
    skip: 'Saltar al contenido',
    docs: 'Documentación',
    play: 'Jugar',
    agentIndex: 'Índice de documentación para agentes',
    notFound: {
      title: 'Página no encontrada · Pixora',
      description: 'No encontramos la página de Pixora que solicitaste.',
      heading: 'Página no encontrada',
      detail: 'Revisa la dirección o vuelve al sitio de Pixora.',
      back: 'Volver a Pixora',
    },
  },
} satisfies Record<Locale, typeof en>;

export const languageNames: Record<Locale, string> = { en: 'English', es: 'Español' };

export function isLocale(value: string | undefined): value is Locale {
  return value === 'en' || value === 'es';
}
