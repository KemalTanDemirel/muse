import React, { useState } from 'react';
import { X, Play, Music, GripVertical, Trash2, ListX, Clock } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { formatTime } from '../services/trackUtils';

const DEFAULT_COVER = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100';

export default function QueuePanel() {
  const {
    currentTrack,
    queue,
    queueIndex,
    isPlaying,
    showQueue,
    setShowQueue,
    playTrack,
    removeFromQueue,
    reorderQueue,
    clearQueue,
  } = usePlayer();
  const { t } = useSettings();
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOver, setDragOver] = useState(null);

  if (!showQueue) return null;

  const upcoming = [];
  for (let i = queueIndex + 1; i < queue.length; i++) {
    if (queue[i]) upcoming.push({ track: queue[i], index: i });
  }
  const totalCount = queue.length;

  const handleDrop = (targetIndex) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      setDragOver(null);
      return;
    }
    reorderQueue(dragIndex, targetIndex);
    setDragIndex(null);
    setDragOver(null);
  };

  return (
    <div className="queue-panel">
      <div className="queue-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Music size={20} color="var(--color-primary)" />
          <div>
            <h3 className="queue-title">{t('queue.title')}</h3>
            <div className="queue-subtitle">{t('queue.total', { count: totalCount })}</div>
          </div>
        </div>
        <button
          className="nav-history-btn"
          onClick={() => setShowQueue(false)}
          title={t('common.close')}
        >
          <X size={18} />
        </button>
      </div>

      <div className="queue-list">
        <div className="queue-section-label">{t('queue.current')}</div>
        {currentTrack ? (
          <div className="queue-item queue-current">
            <img src={currentTrack.imageUrl || DEFAULT_COVER} alt="" className="queue-item-img" />
            <div className="queue-item-info">
              <div className="queue-item-title" style={{ color: 'var(--color-primary)' }}>{currentTrack.title}</div>
              <div className="queue-item-sub">{currentTrack.artist}</div>
            </div>
            <span className="queue-item-dur">{formatTime(currentTrack.duration)}</span>
          </div>
        ) : (
          <div className="queue-empty-mini">—</div>
        )}

        <div className="queue-section-row">
          <span className="queue-section-label" style={{ margin: 0 }}>
            {t('queue.upNext')} ({upcoming.length})
          </span>
          {upcoming.length > 0 && (
            <button className="queue-clear-btn" onClick={clearQueue} title={t('queue.clear')}>
              <ListX size={13} /> {t('queue.clear')}
            </button>
          )}
        </div>

        {upcoming.length > 0 ? (
          <>
            <div className="queue-drag-hint"><GripVertical size={12} /> {t('queue.dragHint')}</div>
            {upcoming.map(({ track, index }, pos) => {
              const canDrag = !track.unsupported;
              return (
                <div
                  key={`${track.id}-${index}`}
                  className={`queue-item ${dragOver === index ? 'drag-over' : ''} ${dragIndex === index ? 'dragging' : ''}`}
                  draggable={canDrag}
                  onDragStart={(e) => {
                    setDragIndex(index);
                    e.dataTransfer.effectAllowed = 'move';
                    try { e.dataTransfer.setData('text/plain', String(index)); } catch {}
                  }}
                  onDragOver={(e) => {
                    if (dragIndex === null) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOver !== index) setDragOver(index);
                  }}
                  onDragLeave={() => { if (dragOver === index) setDragOver(null); }}
                  onDrop={(e) => { e.preventDefault(); handleDrop(index); }}
                  onDragEnd={() => { setDragIndex(null); setDragOver(null); }}
                  onClick={() => playTrack(track, queue, index)}
                >
                  <span className="queue-drag-handle" title={t('queue.dropHint')} onClick={(e) => e.stopPropagation()}>
                    <GripVertical size={14} />
                  </span>
                  <span className="queue-item-index">{pos + 1}</span>
                  <img src={track.imageUrl || DEFAULT_COVER} alt="" className="queue-item-img" />
                  <div className="queue-item-info">
                    <div className="queue-item-title">
                      {track.title}
                      {track.unsupported && <span className="mini-badge warn">{t('local.unsupported')}</span>}
                      {track.hasCue && <span className="mini-badge">CUE</span>}
                    </div>
                    <div className="queue-item-sub">{track.artist}</div>
                  </div>
                  <span className="queue-item-dur">{formatTime(track.duration)}</span>
                  <button
                    className="action-icon-btn queue-remove-btn"
                    title={t('queue.remove')}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFromQueue(index);
                      setDragIndex(null);
                      setDragOver(null);
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </>
        ) : (
          <div className="queue-empty">
            <div className="queue-empty-icon"><Clock size={28} /></div>
            <div>{t('queue.empty')}</div>
            <div className="queue-empty-hint">{t('queue.emptyHint')}</div>
          </div>
        )}
      </div>
    </div>
  );
}
