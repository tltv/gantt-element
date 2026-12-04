import { LitElement } from 'lit';
import { Constructor } from './util/mixin.js';
import { presentUnlessFalse, trueUnlessFalse } from './util/converters.js';
import { property } from 'lit/decorators.js';


export interface BackgroundGridInterface {
    backgroundGridEnabled: boolean;
    useAlwaysPxSizeInBackground: boolean;
    /** @internal */
    initGrid(container: HTMLElement, content: HTMLElement): void;
    /** @internal */
    hideGrid(): void;
    /** @internal */
    showGrid(): void;
    /** @internal */
    setBackgroundSize(gridBlockWidth: string, gridBlockWidthPx: number, gridBlockHeightPx: number): void;
    /** @internal */
    setBackgroundPosition(offsetX: string, offsetY: string, posXPx: number, posYPx: number): void;
}

export const BackgroundGridMixin = <T extends Constructor<LitElement>>(base: T) => {
    class BackgroundGridMixin extends base implements BackgroundGridInterface {

        /** Show the background grid. Hide with `backgroundgridenabled="false"`. */
        @property({ converter: trueUnlessFalse }) backgroundGridEnabled = true;
        /** Size the background grid in pixels also when the timeline fits. */
        @property({ converter: presentUnlessFalse }) useAlwaysPxSizeInBackground = false;

        /** @internal */
        _bgcontainer: HTMLElement;

        /** @internal */
        initGrid(container: HTMLElement, content: HTMLElement) {
            this._bgcontainer = container;
        }

        /** @internal */
        hideGrid() {
            this._bgcontainer.style.backgroundImage = "none";
        }

        /** @internal */
        showGrid() {
            this._bgcontainer.style.removeProperty("background-image");
        }

        /** @internal */
        setBackgroundSize(gridBlockWidth: string, gridBlockWidthPx: number, gridBlockHeightPx: number) {
            this._bgcontainer.style.setProperty("background-size", gridBlockWidth + " " + gridBlockHeightPx + "px");
        }

        /** @internal */
        setBackgroundPosition(offsetX: string, offsetY: string, posXPx: number, posYPx: number) {
            this._bgcontainer.style.setProperty("background-position", offsetX + " " + offsetY);
        }
    }
    return BackgroundGridMixin as Constructor<BackgroundGridInterface> & T;
};