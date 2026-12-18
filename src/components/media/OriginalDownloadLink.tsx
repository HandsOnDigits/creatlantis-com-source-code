import CreateShareLink from '../references/CreateShareLink'
import { referencesApi } from '../../api/references'

interface OriginalDownloadLinkProps {
  mediaId: string
}

function OriginalDownloadLink({ mediaId }: OriginalDownloadLinkProps) {
  return (
    <CreateShareLink
      label="Download original link expiry"
      createLabel="Create download link"
      createdLabel="Download link created"
      create={(expiresIn) => referencesApi.createDownload(mediaId, expiresIn)}
    />
  )
}

export default OriginalDownloadLink
