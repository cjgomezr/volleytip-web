// Las direcciones de las redes de VolleyTip, en un solo lugar: el pie las
// toma de aquí, y también el menú de celular y el pie de los correos.
export const TIKTOK_URL = "https://www.tiktok.com/@volleytip";
export const INSTAGRAM_URL = "https://www.instagram.com/volleytip/";
// El número de FR-003, como se lee y como lo pide wa.me.
export const WHATSAPP_NUMBER = "+57 314 648 6275";
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER.replace(/\D/g, "")}`;

export const SOCIAL_NETWORKS = [
  { id: "tiktok", href: TIKTOK_URL },
  { id: "instagram", href: INSTAGRAM_URL },
  { id: "youtube", href: "https://www.youtube.com/@volleytip" },
  { id: "facebook", href: "https://www.facebook.com/volleytip/" },
  { id: "whatsapp", href: WHATSAPP_URL },
] as const;

export type SocialNetworkId = (typeof SOCIAL_NETWORKS)[number]["id"];
