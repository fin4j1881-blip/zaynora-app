package server

import (
	"strings"

	"wave/internal/model"
)

// fetchRoomQueueRanked returns the room queue ordered by vote count (desc), then insertion order.
func fetchRoomQueueRanked(roomID int) []model.RoomQueueItem {
	queue := []model.RoomQueueItem{}
	rows, err := db.Query(`SELECT q.id, q.room_id, q.added_by, q.media_id, q.media_title, q.media_author, q.media_thumb, q.media_duration,
			COUNT(v.username) AS votes, COALESCE(GROUP_CONCAT(v.username ORDER BY v.created_at SEPARATOR ','), '')
		FROM room_queue q
		LEFT JOIN room_queue_votes v ON v.queue_id = q.id
		WHERE q.room_id = ?
		GROUP BY q.id
		ORDER BY votes DESC, q.id ASC`, roomID)
	if err != nil {
		return queue
	}
	defer rows.Close()
	for rows.Next() {
		var q model.RoomQueueItem
		var voters string
		if rows.Scan(&q.ID, &q.RoomID, &q.AddedBy, &q.MediaID, &q.MediaTitle, &q.MediaAuthor, &q.MediaThumb, &q.MediaDuration, &q.Votes, &voters) != nil {
			continue
		}
		q.Voters = []string{}
		if voters != "" {
			q.Voters = strings.Split(voters, ",")
		}
		queue = append(queue, q)
	}
	return queue
}

// toggleRoomQueueVote adds the user's vote for a queued track, or removes it if already cast.
// It returns false when the track is not in this room's queue.
func toggleRoomQueueVote(roomID, queueID int, username string) bool {
	var exists int
	if db.QueryRow("SELECT COUNT(*) FROM room_queue WHERE id = ? AND room_id = ?", queueID, roomID).Scan(&exists) != nil || exists == 0 {
		return false
	}
	res, err := db.Exec("DELETE FROM room_queue_votes WHERE queue_id = ? AND username = ?", queueID, username)
	if err == nil {
		if n, _ := res.RowsAffected(); n > 0 {
			return true
		}
	}
	_, _ = db.Exec("INSERT IGNORE INTO room_queue_votes (queue_id, room_id, username) VALUES (?, ?, ?)", queueID, roomID, username)
	return true
}
