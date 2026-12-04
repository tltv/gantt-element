/*
 * Attribute converters for boolean options. Lit's Boolean type treats any
 * present attribute as true, so markup like movablesteps="false" could not
 * turn an option off.
 */
import type { ComplexAttributeConverter } from 'lit';

function isFalse(value: string | null): boolean {
    return value !== null && value.trim().toLowerCase() === 'false';
}

/**
 * For options that are on by default: "false" turns the option off, any other
 * value (or a missing attribute) keeps it on. Reflected as "" or "false", so
 * the attribute always matches the property.
 */
export const trueUnlessFalse: ComplexAttributeConverter<boolean> = {
    fromAttribute: (value: string | null): boolean => !isFalse(value),
    toAttribute: (value: boolean): string => (value ? '' : 'false'),
};

/**
 * For options that are off by default: present turns the option on, except
 * the value "false". Reflected like Lit's Boolean type.
 */
export const presentUnlessFalse: ComplexAttributeConverter<boolean> = {
    fromAttribute: (value: string | null): boolean => value !== null && !isFalse(value),
    toAttribute: (value: boolean): string | null => (value ? '' : null),
};
