package server

import "wave/internal/model"

func fetchChannelMessagesPage(commID, chID, beforeID, limit int) ([]model.CommunityMessage, error) {
	if limit <= 0 || limit > 100 {
		limit = 35
	}
	q := `SELECT m.id, m.channel_id, m.community_id, m.sender,
		IF(m.sender='system', 'ZAYNORA Sistem', COALESCE(NULLIF(cm.nickname, ''), u.display_name, m.sender)),
		COALESCE(u.avatar_url, ''), COALESCE(u.avatar_color, '#5B76E8'), COALESCE(u.active_avatar_decor, 'none'),
		COALESCE(u.name_font, 'default'), COALESCE(u.name_gradient, 'none'), COALESCE(u.is_bot, 0),
		COALESCE(CONCAT(NULLIF(b.bot_slug, ''), '#', b.discriminator), ''),
		m.content, m.gif_url, m.media_id, m.media_title, m.media_thumb,
		m.attachment_url, m.attachment_name, m.attachment_size, m.attachment_type, COALESCE(m.components_json, ''), COALESCE(m.embeds_json, ''), COALESCE(m.reply_to_id, 0), (m.edited_at IS NOT NULL), m.is_system,
		DATE_FORMAT(m.created_at, '%H:%i'), DATE_FORMAT(m.created_at, '%Y-%m-%d')
		FROM community_messages m
		LEFT JOIN community_members cm ON cm.community_id = m.community_id AND cm.username = m.sender
		LEFT JOIN users u ON u.username = m.sender
		LEFT JOIN bots b ON b.bot_username = m.sender
		WHERE m.channel_id = ? AND m.community_id = ?`
	args := []any{chID, commID}
	if beforeID > 0 {
		q += " AND m.id < ?"
		args = append(args, beforeID)
	}
	q += " ORDER BY m.id DESC LIMIT ?"
	args = append(args, limit)
	rows, err := db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	msgs := []model.CommunityMessage{}
	for rows.Next() {
		var m model.CommunityMessage
		if rows.Scan(&m.ID, &m.ChannelID, &m.CommunityID, &m.Sender, &m.DisplayName, &m.AvatarURL, &m.AvatarColor, &m.ActiveAvatarDecor, &m.NameFont, &m.NameGradient, &m.IsBot, &m.BotTag,
			&m.Content, &m.GifURL, &m.MediaID, &m.MediaTitle, &m.MediaThumb,
			&m.AttachmentURL, &m.AttachmentName, &m.AttachmentSize, &m.AttachmentType, &m.ComponentsJSON, &m.EmbedsJSON, &m.ReplyToID, &m.IsEdited, &m.IsSystem, &m.CreatedAt, &m.DateKey) == nil {
			msgs = append(msgs, m)
		}
	}
	for i, j := 0, len(msgs)-1; i < j; i, j = i+1, j-1 {
		msgs[i], msgs[j] = msgs[j], msgs[i]
	}
	enrichMessagesWithReactions(msgs)
	enrichCommMessagesReplies(msgs)
	return msgs, nil
}
