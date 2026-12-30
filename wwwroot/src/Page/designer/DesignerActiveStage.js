import React from 'react';
import { Layer, Line, Rect, Stage, Transformer } from 'react-konva';
import { Html } from 'react-konva-utils';
import ConElement from '../ConElement';
import SvgBackground from '../SvgBackground';
import { findFirstHtmlOverlayIndex } from '../layerOrder';

export default function DesignerActiveStage({
    displayedStageWidth,
    displayedStageHeight,
    stageDimensions,
    stageRef,
    layerRef,
    onClickTap,
    onMouseDown,
    onMouseUp,
    onMouseMove,
    backgroundImage,
    safeStageWidth,
    safeStageHeight,
    images,
    renderImages,
    imagesRef,
    simulationEnabled,
    selectedId,
    selectedIdRef,
    selectedIds,
    selectedIdsRef,
    marqueeHoverIds,
    hoverElementIds,
    setHoverElementIds,
    hoverHighlightIds,
    alignmentAnchorIds,
    quickTextEdit,
    openMicroModuleEditor,
    openRoomEditor,
    openRopeEditor,
    ropeEditId,
    drawingRope,
    multiDragRef,
    pendingDragFollowerIdsRef,
    getExpandedSelectionIds,
    toolType,
    handleToolBack,
    handleShapeDragStart,
    handleShapeDragMove,
    brush,
    paintTargets,
    selectShapes,
    setSelectedId,
    setDragShape,
    clearSnapGuides,
    commitMultiDragPositions,
    handleShapeChange,
    snapGuideVRef,
    snapGuideHRef,
    transformRefids,
    getBoundedTransformerBox,
    selectionRectRef,
    snapGuideVDomRef,
    snapGuideHDomRef,
    selectionRectDomRef,
}) {
    const firstHtmlOverlayIndex = findFirstHtmlOverlayIndex(images);

    return (
        <Stage
            className="canvasStage canvasStage2"
            style={{ position: 'relative' }}
            width={displayedStageWidth}
            height={displayedStageHeight}
            scaleX={stageDimensions.scalex}
            scaleY={stageDimensions.scaley}
            ref={stageRef}
            onClick={onClickTap}
            onTap={onClickTap}
            onMouseDown={onMouseDown}
            onMouseUp={onMouseUp}
            onMouseMove={onMouseMove}
            key="stage001"
        >
            <Layer ref={layerRef} style={{ backgroundColor: '#fff' }}>
                {(backgroundImage && typeof backgroundImage === 'string') && (
                    <SvgBackground
                        backgroundUrl={backgroundImage}
                        width={safeStageWidth}
                        height={safeStageHeight} />
                )}
                {images.map((shape, index) => {
                    const renderShape = renderImages[index] || shape;
                    const isUnlocked = !simulationEnabled && shape.draggable !== false;
                    const isPrimarySelected = isUnlocked && shape.id === selectedId && selectedIds.length === 0;
                    const hasSelectionFrame = isUnlocked && (
                        selectedIds.includes(shape.id)
                        || marqueeHoverIds.includes(shape.id)
                        || (shape.id === selectedId && selectedIds.length === 0)
                    );
                    const isElementHover = hoverElementIds.includes(shape.id);
                    const isAlignmentAnchor = alignmentAnchorIds.includes(shape.id);
                    const aboveHtmlOverlay = firstHtmlOverlayIndex >= 0 && index > firstHtmlOverlayIndex;

                    return (
                        <ConElement
                            id={shape.id}
                            key={shape.id}
                            layerIndex={index}
                            aboveHtmlOverlay={aboveHtmlOverlay}
                            shapeProps={renderShape}
                            isSimulationMode={simulationEnabled}
                            onTextQuickEdit={quickTextEdit.open}
                            onOpenMicroModuleEditor={openMicroModuleEditor}
                            onOpenRoomEditor={openRoomEditor}
                            inlineEditor={quickTextEdit.editingId === shape.id ? quickTextEdit.editor : null}
                            isSelected={isPrimarySelected}
                            editingRope={isPrimarySelected && ropeEditId === shape.id}
                            onEditRope={!shape.groupId && !brush && !drawingRope ? openRopeEditor : null}
                            showSelectionFrame={hasSelectionFrame}
                            isAlignmentAnchor={isAlignmentAnchor}
                            isHoverHighlighted={hoverHighlightIds.includes(shape.id)}
                            isElementHover={isElementHover}
                            onHoverEnter={(s) => {
                                if (multiDragRef.current.active) return;
                                if (s.draggable === false) {
                                    setHoverElementIds([s.id]);
                                    return;
                                }
                                const groupIds = getExpandedSelectionIds(s.id).filter((id) => {
                                    const member = imagesRef.current.find((m) => m.id === id);
                                    return member && member.draggable !== false;
                                });
                                setHoverElementIds(groupIds.length > 0 ? groupIds : [s.id]);
                            }}
                            onHoverLeave={() => {
                                if (multiDragRef.current.active) return;
                                setHoverElementIds([]);
                            }}
                            toolType={shape.id === selectedId ? toolType : null}
                            onToolBack={(newShapeProps, type) => {
                                handleToolBack(newShapeProps, type);
                            }}
                            onDragStart={(e, currentShape) => handleShapeDragStart(e, currentShape)}
                            onDragMove={(e, currentShape) => handleShapeDragMove(e, currentShape)}
                            onSelect={(evt) => {
                                if (brush && evt && evt.evt && !evt.evt.__draggingSelection && !evt.evt.ctrlKey && !evt.evt.metaKey) {
                                    evt.cancelBubble = true;
                                    paintTargets([shape.id]);
                                    return;
                                }
                                if (evt && evt.evt && (evt.evt.ctrlKey || evt.evt.metaKey)) {
                                    return;
                                }
                                if (evt && evt.evt && evt.evt.__draggingSelection) {
                                    return;
                                }
                                const groupSelectionIds = getExpandedSelectionIds(shape.id);
                                if (groupSelectionIds.length > 1) {
                                    const same = selectedIdsRef.current.length === groupSelectionIds.length
                                        && groupSelectionIds.every((id) => selectedIdsRef.current.includes(id));
                                    if (same && selectedIdRef.current === shape.id) {
                                        return;
                                    }
                                    selectShapes(groupSelectionIds);
                                    selectedIdsRef.current = groupSelectionIds;
                                    setSelectedId(shape.id);
                                    selectedIdRef.current = shape.id;
                                    setDragShape(shape);
                                    return;
                                }
                                if (selectedId !== shape.id) {
                                    setSelectedId(null);
                                    setDragShape(null);
                                    selectShapes([]);
                                    selectedIdsRef.current = [];
                                    setTimeout(() => {
                                        setSelectedId(shape.id);
                                        selectedIdRef.current = shape.id;
                                        setDragShape(shape);
                                    });
                                }
                            }}
                            onChange={(newShapeProps) => {
                                if (pendingDragFollowerIdsRef.current.has(shape.id)) {
                                    pendingDragFollowerIdsRef.current.delete(shape.id);
                                    return;
                                }
                                if (multiDragRef.current.active && multiDragRef.current.draggedId === shape.id) {
                                    const pending = multiDragRef.current.pendingPositions;
                                    multiDragRef.current = {
                                        active: false,
                                        draggedId: null,
                                        startPositions: {},
                                        pendingPositions: null,
                                    };
                                    pendingDragFollowerIdsRef.current = new Set();
                                    clearSnapGuides();
                                    if (pending) {
                                        commitMultiDragPositions(pending);
                                        return;
                                    }
                                }
                                clearSnapGuides();
                                handleShapeChange(newShapeProps, shape.id);
                            }}
                        />
                    );
                })}
                <Line
                    ref={snapGuideVRef}
                    visible={false}
                    points={[0, 0, 0, 0]}
                    stroke="#148cf1"
                    strokeWidth={1}
                    dash={[6, 4]}
                    listening={false}
                />
                <Line
                    ref={snapGuideHRef}
                    visible={false}
                    points={[0, 0, 0, 0]}
                    stroke="#148cf1"
                    strokeWidth={1}
                    dash={[6, 4]}
                    listening={false}
                />
                <Transformer
                    ref={transformRefids}
                    flipEnabled={false}
                    borderEnabled={false}
                    anchorSize={0}
                    rotateEnabled={false}
                    boundBoxFunc={(oldBox, newBox) => getBoundedTransformerBox(oldBox, newBox)}
                />
                <Rect fill="rgba(0,0,255,0.5)" ref={selectionRectRef} />
                <Html transform={false} divProps={{ style: { pointerEvents: 'none', position: 'absolute', inset: 0, zIndex: 55000 } }}>
                    <div ref={snapGuideVDomRef} style={{ position: 'absolute', display: 'none', width: 0, pointerEvents: 'none' }} />
                    <div ref={snapGuideHDomRef} style={{ position: 'absolute', display: 'none', height: 0, pointerEvents: 'none' }} />
                    <div ref={selectionRectDomRef} style={{ position: 'absolute', display: 'none', backgroundColor: 'rgba(0, 161, 255, 0.18)', border: '1px solid #00a1ff', boxSizing: 'border-box', pointerEvents: 'none' }} />
                </Html>
            </Layer>
        </Stage>
    );
}
