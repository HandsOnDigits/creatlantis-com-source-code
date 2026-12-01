import default_pp from '../assets/images/default_pp.webp'

interface profileInfo {
  name: string
  image?: string | null
  tagline?: string | null
}

export function ProfileIcon({ name, image, tagline }: profileInfo) {
  return (
    <div className="user-profile inline-flex items-center p-2">
      <img className="h-auto w-20" src={image ?? default_pp} alt="" />

      <div className="p-3 pb-0">
        <p className="text-lg font-semibold">{name}</p>

        {tagline && <p className="text-sm opacity-70">{tagline}</p>}
      </div>
    </div>
  )
}
