import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../../components/AuthContext'
import { useLive } from '../../components/LiveContext'
import {
  notesApi,
  type NotesConversationMembership,
  type NotesMessage,
} from '../../api/index'
import type { NavTab } from '../../components/NavTabs'

import { ApiError } from '../../api/client'

export function useNotes() {
  const { user } = useAuth()
  const { subscribe } = useLive()

  const [searchParams] = useSearchParams()
  const requestedConversationId = searchParams.get('conversationId')

  const [conversations, setConversations] = useState<
    NotesConversationMembership[]
  >([])
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null)
  const [activeTab, setActiveTab] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL')
  const [messages, setMessages] = useState<NotesMessage[]>([])
  const [content, setContent] = useState('')
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editContent, setEditContent] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [loading, setLoading] = useState(true)
  const [messagesLoading, setMessagesLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [contactUnavailable, setContactUnavailable] = useState(false)

  const [confirmingDeleteMessageId, setConfirmingDeleteMessageId] = useState<
    string | null
  >(null)
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(
    null,
  )
  const [confirmingEndConversation, setConfirmingEndConversation] =
    useState(false)
  const [endingConversation, setEndingConversation] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadConversations() {
      try {
        setLoading(true)
        setError(null)

        const response = await notesApi.listConversations()

        if (!cancelled) {
          setConversations(response.conversations)
          const requestedConversation = response.conversations.find(
            (conversation) =>
              conversation.conversationId === requestedConversationId,
          )

          setSelectedConversationId(
            (current) =>
              current ??
              requestedConversation?.conversationId ??
              response.conversations[0]?.conversationId ??
              null,
          )
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load Notes conversations:', err)
          setError('Unable to load your conversations.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadConversations()

    return () => {
      cancelled = true
    }
  }, [requestedConversationId])

  useEffect(() => {
    setConfirmingDeleteMessageId(null)
    setConfirmingEndConversation(false)
    setContactUnavailable(false)

    if (!selectedConversationId) {
      setMessages([])
      return
    }

    let cancelled = false

    async function loadMessages() {
      try {
        setMessagesLoading(true)
        setError(null)

        const response = await notesApi.listMessages(selectedConversationId!)

        if (cancelled) return

        setMessages(response.messages)

        try {
          await notesApi.markRead(selectedConversationId!)
          setConversations((current) =>
            current.map((conversation) =>
              conversation.conversationId === selectedConversationId
                ? { ...conversation, unreadCount: 0 }
                : conversation,
            ),
          )
        } catch (readError) {
          console.error('Failed to mark conversation as read:', readError)
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load conversation:', err)
          setError('Unable to load this conversation.')
        }
      } finally {
        if (!cancelled) setMessagesLoading(false)
      }
    }

    loadMessages()

    return () => {
      cancelled = true
    }
  }, [selectedConversationId])

  useEffect(() => {
    const unsubscribe = subscribe((event) => {
      if (event.type !== 'notes.message.created') return

      const data = event.data as { conversationId?: unknown }

      if (typeof data.conversationId !== 'string') return

      const conversationId = data.conversationId

      async function refreshConversation() {
        try {
          const conversationsResponse = await notesApi.listConversations()
          setConversations(conversationsResponse.conversations)

          if (conversationId === selectedConversationId) {
            const messagesResponse = await notesApi.listMessages(conversationId)

            setMessages(messagesResponse.messages)

            await notesApi.markRead(conversationId)

            setConversations((current) =>
              current.map((conversation) =>
                conversation.conversationId === conversationId
                  ? { ...conversation, unreadCount: 0 }
                  : conversation,
              ),
            )
          }
        } catch (error) {
          console.error('Failed to refresh Notes after live message:', error)
        }
      }

      void refreshConversation()
    })

    return unsubscribe
  }, [subscribe, selectedConversationId])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedContent = content.trim()

    if (
      !selectedConversationId ||
      !trimmedContent ||
      sending ||
      contactUnavailable
    ) {
      return
    }

    try {
      setSending(true)
      setError(null)

      const response = await notesApi.sendMessage(
        selectedConversationId,
        trimmedContent,
      )

      setMessages((current) => [...current, response.message])
      setContent('')

      setConversations((current) =>
        current.map((conversation) =>
          conversation.conversationId === selectedConversationId
            ? {
                ...conversation,
                lastMessage: {
                  content: response.message.content,
                  createdAt: response.message.createdAt,
                  senderIdentityId: response.message.senderIdentityId,
                },
                lastMessageAt: response.message.createdAt,
              }
            : conversation,
        ),
      )
    } catch (err) {
      console.error('Failed to send message:', err)

      if (err instanceof ApiError && err.status === 403) {
        setContactUnavailable(true)
        setError(null)
      } else {
        setError('Unable to send your message.')
      }
    } finally {
      setSending(false)
    }
  }

  async function handleSaveEdit(messageId: string) {
    if (!selectedConversationId || savingEdit) return

    const trimmedContent = editContent.trim()

    if (!trimmedContent) {
      setError('A message cannot be empty.')
      return
    }

    try {
      setSavingEdit(true)
      setError(null)

      await notesApi.editMessage(
        selectedConversationId,
        messageId,
        trimmedContent,
      )

      setMessages((current) =>
        current.map((message) =>
          message.id === messageId
            ? {
                ...message,
                content: trimmedContent,
                editedAt: new Date().toISOString(),
              }
            : message,
        ),
      )

      setEditingMessageId(null)
      setEditContent('')
    } catch (err) {
      console.error('Failed to edit message:', err)
      setError('Unable to edit your message.')
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleConfirmDeleteMessage(messageId: string) {
    if (!selectedConversationId || deletingMessageId) return

    try {
      setDeletingMessageId(messageId)
      setError(null)

      await notesApi.deleteMessage(selectedConversationId, messageId)

      const remainingMessages = messages.filter(
        (message) => message.id !== messageId,
      )
      const latestMessage = remainingMessages.at(-1)

      setMessages(remainingMessages)
      setConfirmingDeleteMessageId(null)

      setConversations((current) =>
        current.map((conversation) =>
          conversation.conversationId === selectedConversationId
            ? {
                ...conversation,
                lastMessage: latestMessage
                  ? {
                      content: latestMessage.content,
                      createdAt: latestMessage.createdAt,
                      senderIdentityId: latestMessage.senderIdentityId,
                    }
                  : null,
                lastMessageAt: latestMessage?.createdAt ?? null,
              }
            : conversation,
        ),
      )
    } catch (err) {
      console.error('Failed to delete message:', err)
      setError('Unable to delete your message.')
    } finally {
      setDeletingMessageId(null)
    }
  }

  async function handleConfirmEndConversation() {
    if (!selectedConversationId || endingConversation) return

    try {
      setEndingConversation(true)
      setError(null)

      await notesApi.endConversation(selectedConversationId)

      const remainingConversations = conversations.filter(
        (conversation) =>
          conversation.conversationId !== selectedConversationId,
      )

      setConversations(remainingConversations)
      setSelectedConversationId(
        remainingConversations[0]?.conversationId ?? null,
      )
      setMessages([])
      setConfirmingEndConversation(false)
    } catch (err) {
      console.error('Failed to end conversation:', err)
      setError('Unable to end this conversation.')
    } finally {
      setEndingConversation(false)
    }
  }

  const selectedConversation = conversations.find(
    (conversation) => conversation.conversationId === selectedConversationId,
  )

  const tabs: NavTab<'ALL' | 'UNREAD' | 'READ'>[] = [
    { id: 'ALL', label: 'All' },
    { id: 'UNREAD', label: 'Unread' },
    { id: 'READ', label: 'Read' },
  ]

  const filteredConversations = conversations.filter((conversation) => {
    if (activeTab === 'UNREAD') return conversation.unreadCount > 0
    if (activeTab === 'READ') return conversation.unreadCount === 0
    return true
  })

  return {
    user,
    conversations,
    selectedConversationId,
    setSelectedConversationId,
    activeTab,
    setActiveTab,
    messages,
    content,
    setContent,
    editingMessageId,
    setEditingMessageId,
    editContent,
    setEditContent,
    savingEdit,
    loading,
    messagesLoading,
    sending,
    error,
    contactUnavailable,
    confirmingDeleteMessageId,
    setConfirmingDeleteMessageId,
    deletingMessageId,
    confirmingEndConversation,
    setConfirmingEndConversation,
    endingConversation,
    selectedConversation,
    tabs,
    filteredConversations,
    handleSubmit,
    handleSaveEdit,
    handleConfirmDeleteMessage,
    handleConfirmEndConversation,
  }
}
