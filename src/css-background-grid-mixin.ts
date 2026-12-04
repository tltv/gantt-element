import { LitElement } from 'lit';
import { Constructor } from './util/mixin.js';
import { presentUnlessFalse, trueUnlessFalse } from './util/converters.js';
import { property } from 'lit/decorators.js';


export interface BackgroundGridInterface {
    backgroundGridEnabled: boolean;
    useAlwaysPxSizeInBackground: boolean;
    initGrid(container: HTMLElement, content: HTMLElement): void;
    hideGrid(): void;
    showGrid(): void;
    setBackgroundSize(gridBlockWidth: string, gridBlockWidthPx: number, gridBlockHeightPx: number): void;
    setBackgroundPosition(offsetX: string, offsetY: string, posXPx: number, posYPx: number): void;
}

export const BackgroundGridMixin = <T extends Constructor<LitElement>>(base: T) => {
    class BackgroundGridMixin extends base implements BackgroundGridInterface {

        @property({ converter: trueUnlessFalse }) backgroundGridEnabled = true;
        @property({ converter: presentUnlessFalse }) useAlwaysPxSizeInBackground = false;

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
    return BackgroundGridMixin as Constructor<BackgroundGridInterface> & T;
};