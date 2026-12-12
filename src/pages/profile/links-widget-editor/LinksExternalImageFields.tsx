interface LinksExternalImageFieldsProps {
  imageUrl: string
  onChange: (url: string) => void
}

export default function LinksExternalImageFields({
  imageUrl,
  onChange,
}: LinksExternalImageFieldsProps) {
  return (
    <label className="flex flex-col gap-1">
      <span>Image URL</span>
      <input
        type="url"
        value={imageUrl}
        onChange={(event) => onChange(event.target.value)}
        placeholder="https://example.com/image.jpg"
        className="border-style bg-background-blend p-2"
      />
    </label>
  )
}
