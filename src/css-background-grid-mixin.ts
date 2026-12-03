import { LitElement } from 'lit';
import { property } from 'lit/decorators.js';

/*
 * Boolean attribute that can also be turned off with the value "false"
 * (e.g. backgroundgridenabled="false"). Lit's Boolean type treats any
 * present attribute as true.
 */
const booleanAttributeConverter = {
    fromAttribute: (value: string | null): boolean => value !== null && value.toLowerCase() !== 'false',
};

type Constructor<T = object> = {
    new(...args: any[]): T;
    prototype: T;
};

export interface BackgroundGridInterface {
    backgroundGridEnabled: boolean;
    useAlwaysPxSizeInBackground: boolean;
    initGrid(container: HTMLElement, content: HTMLElement): void;
    hideGrid(): void;
    showGrid(): void;
    setBackgroundSize(gridBlockWidth: string, gridBlockWidthPx: number, gridBlockHeightPx: number): void;
    setBackgroundPosition(offsetX: string, offsetY: string, posXPx: number, posYPx: number): void;
}

export const BackgroundGridMixin = <T extends Constructor<LitElement>>(
    base: T
): T & Constructor<BackgroundGridInterface> => {
    class BackgroundGridMixin extends base implements BackgroundGridInterface {

        @property({ converter: booleanAttributeConverter }) backgroundGridEnabled = true;
        @property({ converter: booleanAttributeConverter }) useAlwaysPxSizeInBackground = false;

        _bgcontainer: HTMLElement;

        initGrid(container: HTMLElement, content: HTMLElement) {
            this._bgcontainer = container;
        }

        hideGrid() {
            this._bgcontainer.style.backgroundImage = "none";
        }

        showGrid() {
            this._bgcontainer.style.removeProperty("background-image");
        }

        setBackgroundSize(gridBlockWidth: string, gridBlockWidthPx: number, gridBlockHeightPx: number) {
            this._bgcontainer.style.setProperty("background-size", gridBlockWidth + " " + gridBlockHeightPx + "px");
        }

        setBackgroundPosition(offsetX: string, offsetY: string, posXPx: number, posYPx: number) {
            this._bgcontainer.style.setProperty("background-position", offsetX + " " + offsetY);
        }
    }
    return BackgroundGridMixin;
};