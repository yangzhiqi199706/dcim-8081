import React from 'react';
import BarChartIcon from '@mui/icons-material/BarChart';
import DashboardCustomizeIcon from '@mui/icons-material/DashboardCustomize';
import DnsIcon from '@mui/icons-material/Dns';
import Layers from '@mui/icons-material/Layers';
import MonitorIcon from '@mui/icons-material/Monitor';
import PhotoIcon from '@mui/icons-material/Photo';
import SensorDoorIcon from '@mui/icons-material/SensorDoor';
import SensorsIcon from '@mui/icons-material/Sensors';
import StarIcon from '@mui/icons-material/Star';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import WallpaperIcon from '@mui/icons-material/Wallpaper';
import WidgetsIcon from '@mui/icons-material/Widgets';
import { t } from '../i18n';
import {
    ASSET_COMPONENTS_NAV_ID,
    BASIC_COMPONENTS_NAV_ID,
    CHART_COMPONENTS_NAV_ID,
    DOOR_COMPONENTS_NAV_ID,
    INDUSTRIAL_COMPONENTS_NAV_ID,
    MONITORING_COMPONENTS_NAV_ID,
} from './paletteCategories';

export {
    ASSET_COMPONENTS_NAV_ID,
    BASIC_COMPONENTS_NAV_ID,
    CHART_COMPONENTS_NAV_ID,
    DOOR_COMPONENTS_NAV_ID,
    INDUSTRIAL_COMPONENTS_NAV_ID,
    MONITORING_COMPONENTS_NAV_ID,
};

export const nav = [
    {
        id: 0,
        title: t('itemBox.myPages'),
        icon: <Layers />,
    },
    {
        id: BASIC_COMPONENTS_NAV_ID,
        title: t('itemBox.basicComponents'),
        icon: <DashboardCustomizeIcon />,
    },
    {
        id: INDUSTRIAL_COMPONENTS_NAV_ID,
        title: t('itemBox.industrialComponents'),
        icon: <MonitorIcon />,
    },
    {
        id: MONITORING_COMPONENTS_NAV_ID,
        title: t('itemBox.monitoringComponents'),
        icon: <SensorsIcon />,
    },
    {
        id: CHART_COMPONENTS_NAV_ID,
        title: t('itemBox.chartComponents'),
        icon: <BarChartIcon />,
    },
    {
        id: ASSET_COMPONENTS_NAV_ID,
        title: t('itemBox.assetComponents'),
        icon: <DnsIcon />,
    },
    {
        id: DOOR_COMPONENTS_NAV_ID,
        title: t('itemBox.doorComponents'),
        icon: <SensorDoorIcon />,
    },
    {
        id: 4,
        title: t('itemBox.pageTemplate'),
        icon: <WallpaperIcon />,
    },
    {
        id: 5,
        title: t('itemBox.defaultGallery'),
        icon: <PhotoIcon />,
    },
    {
        id: 6,
        title: t('itemBox.myGallery'),
        icon: <UploadFileRoundedIcon />,
    },
    {
        id: 7,
        title: t('itemBox.masterControls'),
        icon: <WidgetsIcon />,
    },
    {
        id: 8,
        title: t('itemBox.favorites'),
        icon: <StarIcon />,
    },
];
