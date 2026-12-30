import React, { memo, useState } from 'react';
import { resolveI18nToken, t } from '../../i18n';
import { PropertySection } from '../PropertySection';
import { BubbleStyle } from '../BubbleEditor';
import { isBubble, updateBubble } from '../bubble';
import { isDataTextShape } from '../dataTextInfoCard';
import { chartFieldPatch } from '../chartAttributeControls';
import BatchHostAttributes from '../BatchHostAttributes';
import { BatchDraft, BatchTypeFilter, QuickDataFormat, SizeControls } from '../BatchEditor';
import BatchTextSeries from '../BatchTextSeries';
import { groupByComponentType } from '../batchScope';
import BatchSceneSettings from '../BatchSceneSettings';
import { matchingSelection, editableSelection } from '../batchFunctions';
import { applyBatchGeometry, isBatchGeometryCode } from '../batchGeometry';

export {
    applyHostBindingToSelection,
    getBatchHostBindingState,
    getBatchHostDataSourceState,
    isHostBindingEditable,
    parseHostBindingOption,
} from '../bulkHostBinding';

const batchCommonAttributeTypes = new Set([
    'textarea',
    'number',
    'text',
    'color',
    'selectFamily',
    'select',
    'selectAlign',
    'selectverticalAlign',
    'selectTime',
    'selectDataType',
    'aniSelect',
]);

// Keep text colour separate from a rectangle's fill, even within one button.
const identityTarget = a => {
    if (['description','complexTextValue','buttonText','curTime','runDay'].includes(a.attrWhere)
        && ['fill','fontSize','fontStyle','fontFamily','lineHeight','align','verticalAlign'].includes(a.attrCode)) return 'textStyle';
    if (['myShape','buttonRect'].includes(a.attrWhere)
        && ['fill','opacity','strokeWidth','stroke','cornerRadius'].includes(a.attrCode)) return 'rectStyle';
    return a.attrWhere;
};
const getAttributeIdentity = a => [a.attrType,identityTarget(a),a.attrCode].join('|');

const getShapeAttributeDeclaration = (shape, attribute) => {
    const moduleAttr = shape && shape.moduleJson && shape.moduleJson.attrs && shape.moduleJson.attrs.moduleAttr;
    if (!Array.isArray(moduleAttr)) return null;
    const identity = getAttributeIdentity(attribute);
    for (let groupIndex = 0; groupIndex < moduleAttr.length; groupIndex += 1) {
        const content = moduleAttr[groupIndex] && moduleAttr[groupIndex].attrGroupContent;
        if (!Array.isArray(content)) continue;
        const match = content.find((item) => item && getAttributeIdentity(item) === identity);
        if (match) return match;
    }
    return null;
};

const getShapeAttributeTarget = (shape, attribute) => {
    const children = shape && shape.moduleJson && shape.moduleJson.children;
    if (!Array.isArray(children)) return null;
    const declaration = getShapeAttributeDeclaration(shape,attribute);
    if (!declaration) return null;
    return children.find((child) => (
        child && child.attrs && child.attrs.name === declaration.attrWhere
        && Object.prototype.hasOwnProperty.call(child.attrs, attribute.attrCode)
    )) || null;
};

export const isBatchCommonAttributeEditable = (shape, attribute) => (
    !!attribute
    && batchCommonAttributeTypes.has(attribute.attrType)
    && !!getShapeAttributeTarget(shape, attribute)
);

export const getBatchCommonAttributeGroups = (selectedShapes) => {
    const shapes = Array.isArray(selectedShapes) ? selectedShapes.filter(shape => shape && shape.draggable !== false) : [];
    const firstShapeGroups = shapes[0] && shapes[0].moduleJson && shapes[0].moduleJson.attrs && shapes[0].moduleJson.attrs.moduleAttr;
    if (shapes.length === 0 || !Array.isArray(firstShapeGroups)) return [];
    return firstShapeGroups.map((group) => {
        const attributes = Array.isArray(group && group.attrGroupContent)
            ? group.attrGroupContent.filter((attribute) => (
                isBatchCommonAttributeEditable(shapes[0], attribute)
                && shapes.every((shape) => isBatchCommonAttributeEditable(shape, attribute))
            ))
            : [];
        return {
            name: group && group.attrGroupName,
            attributes,
        };
    }).filter((group) => group.attributes.length > 0);
};

const getBatchCommonAttributeState = (selectedShapes, attribute) => {
    const values = (Array.isArray(selectedShapes) ? selectedShapes : []).map((shape) => {
        const target = getShapeAttributeTarget(shape, attribute);
        return target && target.attrs ? target.attrs[attribute.attrCode] : undefined;
    });
    const value = values[0];
    return {
        value,
        mixed: values.some((item) => item !== value),
    };
};

export const applyCommonAttributeToSelection = (allShapes, selectedIds, attribute, value) => {
    const selectedIdSet = new Set(Array.isArray(selectedIds) ? selectedIds : []);
    if (!attribute || selectedIdSet.size === 0) return allShapes;
    if (attribute.attrType === 'bubbleStyle') {
        return allShapes.map(shape => shape && shape.draggable !== false && selectedIdSet.has(shape.id) ? updateBubble(shape, value) : shape);
    }
    const nextValue = attribute.attrType === 'number' ? Number(value) : value;
    if (attribute.attrType === 'number' && (value == null || !String(value).trim() || !Number.isFinite(nextValue))) return allShapes;
    return (Array.isArray(allShapes) ? allShapes : []).map((shape) => {
        if (!shape || shape.draggable === false || !selectedIdSet.has(shape.id) || !isBatchCommonAttributeEditable(shape, attribute)) return shape;
        if (isBatchGeometryCode(attribute.attrCode)) return applyBatchGeometry(shape, attribute.attrCode, nextValue);
        const target = getShapeAttributeDeclaration(shape,attribute);
        const moduleJson = shape.moduleJson || {};
        const children = Array.isArray(moduleJson.children) ? moduleJson.children : [];
        return {
            ...shape,
            moduleJson: {
                ...moduleJson,
                children: children.map((child) => {
                    if (!child || !child.attrs || child.attrs.name !== target.attrWhere) return child;
                    return {
                        ...child,
                        attrs: {
                            ...child.attrs,
                            ...chartFieldPatch(child.attrs, attribute.attrCode, nextValue),
                        },
                    };
                }),
            },
        };
    });
};

const getBatchSelectOptions = (attributeType) => {
    if (attributeType === 'selectFamily') {
        return [
            [t('auto.k0011'), t('auto.k0011')],
            [t('auto.k0231'), t('auto.k0231')],
            [t('auto.k0232'), t('auto.k0232')],
            [t('auto.k0233'), t('auto.k0233')],
        ];
    }
    if (attributeType === 'select') return [
        ['normal', t('auto.k0438')],
        ['bold', t('auto.k0439')],
        ['italic normal', t('auto.k0440')],
        ['italic bold', t('auto.k0613')],
    ];
    if (attributeType === 'selectAlign') return [
        ['center', t('auto.k0614')],
        ['left', t('auto.k0615')],
        ['right', t('auto.k0616')],
    ];
    if (attributeType === 'selectverticalAlign') return [
        ['middle', t('auto.k0617')],
        ['top', t('auto.k0618')],
        ['bottom', t('auto.k0619')],
    ];
    if (attributeType === 'selectTime') return [
        ['1', 'y/m/d h:m:s'],
        ['2', 'y-m-d h:m:s'],
        ['3', 'y/m/d'],
        ['4', 'y-m-d'],
        ['5', 'h:m:s'],
    ];
    if (attributeType === 'selectDataType') return [
        ['hour', t('auto.k0435')],
        ['day', t('auto.k0436')],
        ['month', t('auto.k0437')],
    ];
    if (attributeType === 'aniSelect') return [
        ['slide', t('auto.k0430')],
        ['fade', t('auto.k0431')],
        ['cube', t('auto.k0432')],
        ['coverflow', t('auto.k0433')],
        ['flip', t('auto.k0434')],
    ];
    return [];
};

const BatchCommonAttributeControl = memo((props) => {
    const attribute = props.attribute;
    const attrLabel = resolveI18nToken(attribute.attrName);
    const state = getBatchCommonAttributeState(props.selectedShapes, attribute);
    const inputValue = state.mixed ? '' : state.value;
    const controlKey = `${getAttributeIdentity(attribute)}|${state.mixed}|${String(inputValue)}`;
    const applyValue = (value) => {
        if (typeof props.onApply === 'function') props.onApply(attribute, value);
    };
    const applyBlurValue = (event) => {
        if (attribute.attrType === 'number' && (!event.target.value.trim() ||
            (isBatchGeometryCode(attribute.attrCode) && (Number(event.target.value) <= 0 ||
                (['rowNum','colNum'].includes(attribute.attrCode) && (!Number.isInteger(Number(event.target.value)) || Number(event.target.value)>10000)))))) {
            event.target.value = inputValue;
            return;
        }
        if (event.target.value !== String(inputValue === undefined || inputValue === null ? '' : inputValue)) {
            applyValue(event.target.value);
        }
    };

    if (attribute.attrType === 'textarea') {
        return <div className="attrBox">
            <label>{attrLabel}</label>
            <textarea
                key={controlKey}
                defaultValue={inputValue}
                placeholder={state.mixed ? t('designer.batchAttributes.mixedValue') : ''}
                onBlur={applyBlurValue}
            />
        </div>;
    }
    if (attribute.attrType === 'text' || attribute.attrType === 'number') {
        return <div className="attrBox">
            <label>{attrLabel}</label>
            <input
                key={controlKey}
                type={attribute.attrType === 'number' ? 'number' : 'text'}
                step={attribute.attrType === 'number' ? '0.1' : undefined}
                onKeyDown={e=>{ if(e.key==='Enter') e.target.blur(); }}
                defaultValue={inputValue}
                placeholder={state.mixed ? t('designer.batchAttributes.mixedValue') : ''}
                onBlur={applyBlurValue}
            />
        </div>;
    }
    if (attribute.attrType === 'color') {
        return <div className="attrBox">
            <label>{attrLabel}</label>
            <input
                type="color"
                aria-label={state.mixed ? t('bulk.mixed') : attribute.attrName}
                value={state.value || '#000000'}
                onChange={(event) => applyValue(event.target.value)}
            />
            {state.mixed && <small className="vi-bulk-mixed">{t('bulk.mixed')}</small>}
        </div>;
    }
    const options = getBatchSelectOptions(attribute.attrType);
    return <div className="attrBox">
        <label>{attrLabel}</label>
        <select
            key={controlKey}
            defaultValue={inputValue}
            onChange={(event) => applyValue(event.target.value)}
        >
            {state.mixed && <option value="" disabled>{t('designer.batchAttributes.mixedValue')}</option>}
            {options.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
    </div>;
});

const BatchCommonAttributes = memo((props) => {
    const selectedShapes = Array.isArray(props.selectedShapes) ? props.selectedShapes : [];
    const groups = getBatchCommonAttributeGroups(selectedShapes).map(group => ({
        ...group, attributes: group.attributes.filter(a => !['width','height'].includes(a.attrCode))
    })).filter(group => group.attributes.length);
    if (groups.length === 0) return null;
    return <PropertySection title={t('designer.batchAttributes.title')}>
        <div className="attrBox batchHostSelectionCount">{t('designer.batchHost.selectedElements').replace('{count}', String(selectedShapes.length))}</div>
        {groups.map((group, groupIndex) => <PropertySection key={`${group.name || 'group'}-${groupIndex}`} title={group.name}>
            {group.attributes.map((attribute) => <BatchCommonAttributeControl
                key={getAttributeIdentity(attribute)}
                attribute={attribute}
                selectedShapes={selectedShapes}
                onApply={props.onBatchCommonAttributeChange}
            />)}
        </PropertySection>)}
    </PropertySection>;
});

export const BatchAttributes = memo((props) => {
    const [editing, setEditing] = useState(false);
    const [type, setType] = useState('');
    const editable = editableSelection(props.selectedShapes);
    const skipped = props.selectedShapes.length - editable.length;
    const groups = groupByComponentType(editable);
    const group = groups.get(type);
    const shapes = group ? group.shapes : editable;
    const matching = matchingSelection(shapes);
    const ids = shapes.map(s => s.id);
    const onPatch = (fn, original) => props.onBatchPatch && props.onBatchPatch(fn, ids, original);
    const onCommon = (attr, value) => props.onBatchCommonAttributeChange && props.onBatchCommonAttributeChange(attr, value, ids);
    if (props.isSimulationMode || !shapes.length) return <div className="attrLocked">
        {t(props.isSimulationMode ? 'bulk.simulation' : 'auto.k0425')}</div>;
    const panelProps = { ...props, selectedShapes:shapes, onBatchCommonAttributeChange:onCommon };
    const scope = group ? t('bulk.filtered').replace('{type}',group.name).replace('{n}',shapes.length)
        : t('bulk.scope').replace('{n}',shapes.length);
    return <div className="vi-bulk-panel">
        {skipped>0 && <div className="vi-bulk-warn">{t('bulk.locked').replace('{n}',skipped)}</div>}
        {!editing && groups.size > 1 && <BatchTypeFilter groups={groups} total={editable.length}
            active={type} onSelect={setType} />}
        {editing && matching ? <BatchDraft shapes={shapes} Editor={props.Editor} close={()=>setEditing(false)}
            scope={group && scope} referenceId={props.batchReferenceId} onPatch={onPatch}
            diagramShapes={props.diagramShapes}
            useSlaveId={props.useSlaveId} globalDataSourceHost={props.globalDataSourceHost} /> :
            <React.Fragment key={type}>
                <strong role="status" className={group ? 'vi-bulk-scope filtered' : 'vi-bulk-scope'}>{scope}</strong>
                {matching && <button type="button" className="vi-bulk-open" onClick={()=>setEditing(true)}>
                    {t('bulk.functions')}</button>}
                {shapes.every(isDataTextShape) && <QuickDataFormat shapes={shapes} onPatch={onPatch} />}
                <BatchTextSeries shapes={shapes} onPatch={onPatch} />
                <SizeControls shapes={shapes} onPatch={onPatch} />
                <BatchHostAttributes {...panelProps} />
                {shapes.every(isBubble) && <BubbleStyle shapes={shapes} apply={patch =>
                    onCommon({ attrType:'bubbleStyle' },patch)} />}
                <BatchCommonAttributes {...panelProps} />
                {matching && <BatchSceneSettings shapes={shapes} onPatch={onPatch} />}
            </React.Fragment>}
    </div>;
});
