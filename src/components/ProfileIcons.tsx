import {
  Globe,
  Music2,
  Camera,
  Image,
  Mail,
  MessageCircle,
  Phone,
  MapPin,
  Link,
  Heart,
  Star,
  Coffee,
  ShoppingBag,
  Briefcase,
  Gamepad2,
  Palette,
  Code,
  BookOpen,
  Calendar,
  ExternalLink,
} from 'lucide-react'

import type { LucideIcon } from 'lucide-react'

import {
  siInstagram,
  siFacebook,
  siYoutube,
  siGithub,
  siX,
  siTwitch,
  siTiktok,
  siThreads,
  siDiscord,
  siPinterest,
  siReddit,
  siSpotify,
  siSnapchat,
  siWhatsapp,
} from 'simple-icons'

import type { SimpleIcon } from 'simple-icons'

export interface ProfileIconOption {
  name: string
  label: string
  component?: LucideIcon
  brand?: SimpleIcon
}

export const PROFILE_ICONS: ProfileIconOption[] = [
  { name: 'globe', label: 'Website', component: Globe },

  // Social media brand icons
  { name: 'instagram', label: 'Instagram', brand: siInstagram },
  { name: 'facebook', label: 'Facebook', brand: siFacebook },
  { name: 'youtube', label: 'YouTube', brand: siYoutube },
  { name: 'github', label: 'GitHub', brand: siGithub },
  { name: 'linkedin', label: 'LinkedIn', component: Briefcase },
  { name: 'twitter', label: 'Twitter / X', brand: siX },
  { name: 'tiktok', label: 'TikTok', brand: siTiktok },
  { name: 'threads', label: 'Threads', brand: siThreads },
  { name: 'discord', label: 'Discord', brand: siDiscord },
  { name: 'twitch', label: 'Twitch', brand: siTwitch },
  { name: 'pinterest', label: 'Pinterest', brand: siPinterest },
  { name: 'reddit', label: 'Reddit', brand: siReddit },
  { name: 'spotify', label: 'Spotify', brand: siSpotify },
  { name: 'snapchat', label: 'Snapchat', brand: siSnapchat },
  { name: 'whatsapp', label: 'WhatsApp', brand: siWhatsapp },

  // General icons
  { name: 'music', label: 'Music', component: Music2 },
  { name: 'camera', label: 'Camera', component: Camera },
  { name: 'image', label: 'Image', component: Image },
  { name: 'mail', label: 'Email', component: Mail },
  { name: 'message-circle', label: 'Messages', component: MessageCircle },
  { name: 'phone', label: 'Phone', component: Phone },
  { name: 'map-pin', label: 'Location', component: MapPin },
  { name: 'link', label: 'Link', component: Link },
  { name: 'heart', label: 'Heart', component: Heart },
  { name: 'star', label: 'Star', component: Star },
  { name: 'coffee', label: 'Coffee', component: Coffee },
  { name: 'shopping-bag', label: 'Shopping', component: ShoppingBag },
  { name: 'briefcase', label: 'Work', component: Briefcase },
  { name: 'gamepad', label: 'Gaming', component: Gamepad2 },
  { name: 'palette', label: 'Art', component: Palette },
  { name: 'code', label: 'Code', component: Code },
  { name: 'book-open', label: 'Books', component: BookOpen },
  { name: 'calendar', label: 'Calendar', component: Calendar },
  { name: 'external-link', label: 'External link', component: ExternalLink },
]

export function ProfileIcon({
  name,
  size = 20,
}: {
  name: string
  size?: number
}) {
  const option = PROFILE_ICONS.find((item) => item.name === name)

  if (option?.brand) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d={option.brand.path} />
      </svg>
    )
  }

  const Icon = option?.component ?? Globe

  return <Icon size={size} />
}
