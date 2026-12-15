import axios from 'axios';
import { message } from 'antd';
import { createHttpClient } from './httpFactory';
jest.mock('axios', () => ({ create: jest.fn() }));
jest.mock('antd', () => ({ message: { error: jest.fn() } }));
jest.mock('nprogress', () => ({ done: jest.fn() }));
const handler = () => {
    const response = { use: jest.fn() };
    axios.create.mockReturnValue({ defaults:{headers:{post:{}}}, interceptors:{response} });
    createHttpClient({baseURL:'/',withProgress:false});
    return response.use.mock.calls[0][0];
};
beforeEach(() => jest.clearAllMocks());
test('widget requests can avoid repeated global toasts while expired authentication still returns null', () => {
    const read=handler();
    expect(read({data:{code:300},config:{silentErrors:true}})).toBeNull();
    expect(message.error).not.toHaveBeenCalled();
    read({data:{code:300},config:{}});expect(message.error).toHaveBeenCalledTimes(1);
});
test('silent domain failures remain failures for the widget to present inline', () => {
    const read=handler(),data={code:400,msg:'Failed'};
    expect(read({data,config:{silentErrors:true}})).toBe(data);
    expect(message.error).not.toHaveBeenCalled();
    expect(read({data,config:{}})).toBe(data);expect(message.error).toHaveBeenCalledWith('Failed');
});
