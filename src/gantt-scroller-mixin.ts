import { LitElement } from 'lit';
import { Constructor } from './util/mixin.js';
import { query } from 'lit/decorators.js';


export interface GanttScrollerInterface {
    /** @internal */
    _container: HTMLDivElement;
    registerScrollElement(scrollElement: HTMLElement): void;
}

export const GanttScrollerMixin = <T extends Constructor<LitElement>>(base: T) => {
    class GanttScrollerMixin extends base implements GanttScrollerInterface {

        /** @internal */
        @query('#container') _container: HTMLDivElement;

        /** @internal */
        _scrollElement: HTMLElement;
        /** @internal */
        _handleScrollElementScroll: () => void;
        /** @internal */
        _handleContainerScroll: () => void;
        /** @internal */
        _pauseScrollElementScroll: ReturnType<typeof setTimeout>;
        /** @internal */
        _pauseContainerScroll: ReturnType<typeof setTimeout>;

        /**
         * Register additional scroll event handler to the given element. scrollTop from gantt container will be delegated
         * to the given element and vice versa.
         * @param scrollElement Any scrollable element with scrollTop property or null to clear scroll element.
         */
        public registerScrollElement(scrollElement: HTMLElement): void {
            if (!scrollElement) { 
                if(this._scrollElement) {
                    this._scrollElement.removeEventListener('scroll', this._handleScrollElementScroll);
                    this._container.removeEventListener('scroll', this._handleContainerScroll);
                }
                this._scrollElement = scrollElement;
                return;
            }
            this._scrollElement = scrollElement;
            this.updateComplete.then(() => {
                this._handleScrollElementScroll = () => this._onHandleScrollElementScroll();
                this._handleContainerScroll = () => this._onHandleContainerScroll();
                scrollElement.addEventListener('scroll', this._handleScrollElementScroll);
                this._container.addEventListener('scroll', this._handleContainerScroll);
            });
        }

        /** @internal */
        _onHandleScrollElementScroll() {
            clearTimeout(this._pauseContainerScroll);
            if(this._scrollElement.scrollTop == this._container.scrollTop) {
                return;
            }
            this._container.removeEventListener('scroll', this._handleContainerScroll);
            requestAnimationFrame(() => {
                this._container.scrollTop = this._scrollElement.scrollTop > 0 ? this._scrollElement.scrollTop : 0;
            });
            this._pauseContainerScroll = setTimeout(() => this._container.addEventListener('scroll', this._handleContainerScroll), 50);
        }

        /** @internal */
        _onHandleContainerScroll() {
            clearTimeout(this._pauseScrollElementScroll);
            if(this._scrollElement.scrollTop == this._container.scrollTop) {
                return;
            }
            this._scrollElement.removeEventListener('scroll', this._handleScrollElementScroll);
            requestAnimationFrame(() => {
                this._scrollElement.scrollTop = this._container.scrollTop > 0 ? this._container.scrollTop : 0;
            });
            this._pauseScrollElementScroll = setTimeout(() => this._scrollElement.addEventListener('scroll', this._handleScrollElementScroll), 50);
        }
   
    }
    return GanttScrollerMixin as Constructor<GanttScrollerInterface> & T;
};