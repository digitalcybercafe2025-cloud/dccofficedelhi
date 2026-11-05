import { useState, useEffect, useRef, useCallback } from 'react';

export function useDraggableDialog(storageKey) {
  const [position, setPosition] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          // Clamp safely to current screen dimensions
          const maxW = typeof window !== 'undefined' ? window.innerWidth : 1200;
          const maxH = typeof window !== 'undefined' ? window.innerHeight : 800;
          const clampedX = Math.max(10, Math.min(maxW - 120, parsed.x));
          const clampedY = Math.max(10, Math.min(maxH - 100, parsed.y));
          return { x: clampedX, y: clampedY };
        }
      }
    } catch (e) {
      // fallback
    }
    return null;
  });

  const dialogRef = useRef(null);
  const dragRef = useRef({ isDragging: false, startX: 0, startY: 0, initX: 0, initY: 0 });

  const handleMouseDown = useCallback((e) => {
    if (e.button !== 0) return;
    if (e.target.closest('button, input, select, textarea, a, [role="button"]')) return;

    const dialogEl = dialogRef.current;
    if (!dialogEl) return;

    const rect = dialogEl.getBoundingClientRect();
    const currentX = position ? position.x : rect.left;
    const currentY = position ? position.y : rect.top;

    dragRef.current = {
      isDragging: true,
      startX: e.clientX,
      startY: e.clientY,
      initX: currentX,
      initY: currentY
    };

    const handleMouseMove = (moveEvent) => {
      if (!dragRef.current.isDragging) return;
      const dx = moveEvent.clientX - dragRef.current.startX;
      const dy = moveEvent.clientY - dragRef.current.startY;

      const maxW = typeof window !== 'undefined' ? window.innerWidth : 1200;
      const maxH = typeof window !== 'undefined' ? window.innerHeight : 800;
      const newX = Math.max(10, Math.min(maxW - 120, dragRef.current.initX + dx));
      const newY = Math.max(10, Math.min(maxH - 100, dragRef.current.initY + dy));

      const newPos = { x: newX, y: newY };
      setPosition(newPos);
      try {
        localStorage.setItem(storageKey, JSON.stringify(newPos));
      } catch (err) {}
    };

    const handleMouseUp = () => {
      dragRef.current.isDragging = false;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }, [position, storageKey]);

  return {
    position,
    dialogRef,
    handleMouseDown
  };
}
