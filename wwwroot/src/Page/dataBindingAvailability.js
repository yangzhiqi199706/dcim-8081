import { inventory } from './bindingInventory';
import { getDataSourceHealthReport } from './dataSourceHealth';

export const validateDataBindingAvailability = (elements, devices) => {
    const { items } = getDataSourceHealthReport(elements, devices);
    return items.filter(item => item.status === 'unavailable' || (item.status === 'unknown' && inventory([elements[item.index]]).length))
        .map(({ elementId, index, status }) => ({
            code: status === 'unknown' ? 'unchecked-data-binding' : 'unavailable-data-binding',
            severity: 'warning',
            elementId,
            index,
        }));
};

export default validateDataBindingAvailability;
